"use client";

import { useEffect, useState } from "react";
import { BUCKETS } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

/** loading: not signed yet. ready: a URL we can use. error: signing failed (so the caller may show a fallback). */
export type PhotoStatus = "loading" | "ready" | "error";
export type SignedPhoto = { status: PhotoStatus; url?: string };

const TTL_SECONDS = 60 * 60;
/** A URL is reused until a minute before it expires. */
const MARGIN_MS = 60_000;
const STORE = "kupeed:signed-urls:v1";

type Entry = { url: string; expires: number };

// Memory cache, mirrored in sessionStorage so a refresh or a revisit doesn't flash while URLs are fetched again.
const cache = new Map<string, Entry>();
const failed = new Set<string>();
const inflight = new Set<string>();
const listeners = new Set<() => void>();
let hydrated = false;

const keyOf = (bucket: string, path: string) => `${bucket}/${path}`;

function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = sessionStorage.getItem(STORE);
    if (!raw) return;
    const now = Date.now();
    for (const [key, entry] of Object.entries(JSON.parse(raw) as Record<string, Entry>)) {
      if (entry.expires > now) cache.set(key, entry);
    }
  } catch {
    /* private window or corrupt data: start empty */
  }
}

function persist() {
  try {
    const now = Date.now();
    const out: Record<string, Entry> = {};
    for (const [key, entry] of cache) if (entry.expires > now) out[key] = entry;
    sessionStorage.setItem(STORE, JSON.stringify(out));
  } catch {
    /* storage full or unavailable: the memory cache still works */
  }
}

const lookup = (key: string, now: number) => {
  const entry = cache.get(key);
  return entry && entry.expires > now ? entry : undefined;
};

function notify() {
  listeners.forEach((fn) => fn());
}

// All the photos asked for in the same moment (one render, or one data load) go out as ONE createSignedUrls request.
const pending = new Map<string, Set<string>>();
let flushScheduled = false;

async function flush() {
  flushScheduled = false;
  const batches = [...pending.entries()];
  pending.clear();
  await Promise.all(
    batches.map(async ([bucket, set]) => {
      const paths = [...set];
      try {
        const { data, error } = await getSupabase().storage.from(bucket).createSignedUrls(paths, TTL_SECONDS);
        const at = Date.now();
        const got = new Set<string>();
        if (!error) {
          for (const item of data ?? []) {
            if (item.path && item.signedUrl) {
              cache.set(keyOf(bucket, item.path), { url: item.signedUrl, expires: at + TTL_SECONDS * 1000 - MARGIN_MS });
              failed.delete(keyOf(bucket, item.path));
              got.add(item.path);
            }
          }
        }
        for (const p of paths) if (!got.has(p)) failed.add(keyOf(bucket, p));
        persist();
      } catch {
        for (const p of paths) failed.add(keyOf(bucket, p));
      } finally {
        for (const p of paths) inflight.delete(keyOf(bucket, p));
        notify();
      }
    }),
  );
}

/**
 * Asks for signed URLs for these paths. Anything already cached (or already being fetched) is skipped, and
 * everything asked for in the same moment is sent as one request. Call it as soon as data arrives to get a head start.
 */
export function requestSignedUrls(paths: (string | null | undefined)[], bucket: string = BUCKETS.photos) {
  hydrate();
  const now = Date.now();
  for (const p of new Set(paths)) {
    if (!p) continue;
    const key = keyOf(bucket, p);
    if (lookup(key, now) || inflight.has(key)) continue;
    failed.delete(key); // a fresh ask is a retry
    inflight.add(key);
    if (!pending.has(bucket)) pending.set(bucket, new Set());
    pending.get(bucket)!.add(p);
  }
  if (pending.size > 0 && !flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flush);
  }
}

/** Signs the photos, then loads the images into the browser cache, so they're ready before they're shown. */
export async function preloadPhotos(paths: (string | null | undefined)[], bucket: string = BUCKETS.photos) {
  requestSignedUrls(paths, bucket);
  await new Promise<void>((resolve) => {
    const check = () => {
      if (paths.every((p) => !p || lookup(keyOf(bucket, p), Date.now()) || failed.has(keyOf(bucket, p)))) {
        listeners.delete(check);
        resolve();
      }
    };
    listeners.add(check);
    check();
  });
  for (const p of paths) {
    const entry = p ? lookup(keyOf(bucket, p), Date.now()) : undefined;
    if (entry) new Image().src = entry.url;
  }
}

function snapshot(wanted: string[], bucket: string): Record<string, SignedPhoto> {
  hydrate();
  const now = Date.now();
  const out: Record<string, SignedPhoto> = {};
  for (const p of wanted) {
    const key = keyOf(bucket, p);
    const hit = lookup(key, now);
    out[p] = hit ? { status: "ready", url: hit.url } : failed.has(key) && !inflight.has(key) ? { status: "error" } : { status: "loading" };
  }
  return out;
}

/**
 * A status for every path: "loading" until its URL is known, "ready" with the URL, or "error". "No photo at all"
 * isn't a status here: callers don't pass a path for that, and show their own fallback.
 */
export function useSignedPhotos(paths: (string | null | undefined)[], bucket: string = BUCKETS.photos): Record<string, SignedPhoto> {
  const key = paths.filter(Boolean).join("|");
  const [, setTick] = useState(0);

  useEffect(() => {
    const onChange = () => setTick((n) => n + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  useEffect(() => {
    requestSignedUrls(key ? key.split("|") : [], bucket);
  }, [key, bucket]);

  return snapshot(key ? key.split("|") : [], bucket);
}

/** Just the URLs that are ready (path → URL). Kept for places that only need that. */
export function useSignedUrls(paths: (string | null | undefined)[], bucket: string = BUCKETS.photos): Record<string, string> {
  const photos = useSignedPhotos(paths, bucket);
  const out: Record<string, string> = {};
  for (const [path, p] of Object.entries(photos)) if (p.url) out[path] = p.url;
  return out;
}
