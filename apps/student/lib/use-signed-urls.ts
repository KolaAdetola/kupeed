"use client";

import { useEffect, useState } from "react";
import { BUCKETS } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

const cache = new Map<string, { url: string; expires: number }>();
const TTL_SECONDS = 60 * 60;

/**
 * Signs many private photo paths in one request and caches the URLs for
 * the session, so scrolling back and forth doesn't re-download anything.
 * Storage policies decide which photos the student may see.
 */
export function useSignedUrls(paths: (string | null | undefined)[], bucket: string = BUCKETS.photos) {
  const key = paths.filter(Boolean).join("|");
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const wanted = key ? key.split("|") : [];
    const now = Date.now();
    const missing = wanted.filter((p) => (cache.get(p)?.expires ?? 0) <= now);
    let cancelled = false;

    const publish = () => {
      if (cancelled) return;
      const out: Record<string, string> = {};
      for (const p of wanted) {
        const hit = cache.get(p);
        if (hit) out[p] = hit.url;
      }
      setUrls(out);
    };

    if (missing.length === 0) {
      publish();
      return;
    }

    getSupabase()
      .storage.from(bucket)
      .createSignedUrls(missing, TTL_SECONDS)
      .then(({ data }) => {
        for (const item of data ?? []) {
          if (item.path && item.signedUrl) {
            cache.set(item.path, { url: item.signedUrl, expires: now + (TTL_SECONDS - 60) * 1000 });
          }
        }
        publish();
      });

    return () => {
      cancelled = true;
    };
  }, [key, bucket]);

  return urls;
}
