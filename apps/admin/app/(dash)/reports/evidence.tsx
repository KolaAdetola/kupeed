"use client";

import { useEffect, useState } from "react";
import { BUCKETS, adminCopy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { formatDate, type EvidenceMessage, type EvidenceProfile, type ReportRow } from "./data";

const c = adminCopy.reports.detail;

/** Short-lived signed URLs: evidence is sensitive, so nothing is cached or made public. */
function useSignedUrls(bucket: string, paths: string[]) {
  const key = paths.join("|");
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getSupabase()
      .storage.from(bucket)
      .createSignedUrls(key.split("|"), 300)
      .then(({ data }) => {
        if (!cancelled) setUrls((data ?? []).map((d) => d.signedUrl).filter((u): u is string => Boolean(u)));
      });
    return () => {
      cancelled = true;
    };
  }, [bucket, key]);
  return key ? urls : [];
}

export function ChatEvidence({ report, messages }: { report: ReportRow; messages: EvidenceMessage[] }) {
  if (!report.include_chat) return <p className="text-sm text-muted">{c.chatNotIncluded}</p>;
  if (messages.length === 0) return <p className="text-sm text-muted">{c.chatEmpty}</p>;

  const byId = new Map(messages.map((m) => [m.id, m]));
  const textOf = (m: EvidenceMessage) =>
    m.kind === "sticker" ? c.sticker(m.sticker ?? "") : (m.body ?? "");

  return (
    <ol aria-label={c.evidence} className="flex max-h-96 flex-col gap-2 overflow-y-auto rounded-2xl bg-sunk p-3">
      {messages.map((m) => {
        const reporter = m.from === "reporter";
        return (
          <li key={m.id} className={cn("flex max-w-[85%] flex-col gap-0.5", reporter ? "self-start" : "self-end items-end")}>
            <span className="text-xs text-muted">
              {c.from[m.from]} · {formatDate(m.at)}
            </span>
            <span
              className={cn(
                "rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap",
                reporter ? "bg-card text-ink" : "bg-coral-tint text-ink-fixed",
              )}
            >
              {m.reply_to && (
                <span className="mb-1 block border-l-2 border-current/40 pl-2 text-xs opacity-75">
                  {c.replyTo}:{" "}
                  {byId.get(m.reply_to) ? `${c.from[byId.get(m.reply_to)!.from]}: ${textOf(byId.get(m.reply_to)!)}` : c.replyUnknown}
                </span>
              )}
              {m.kind === "sticker" ? c.sticker(m.sticker ?? "") : m.kind === "starter" ? `${c.starter}: ${m.body ?? ""}` : m.body}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function ProfileSnapshot({ profile }: { profile: EvidenceProfile }) {
  const urls = useSignedUrls(
    BUCKETS.photos,
    (profile.photos ?? []).map((p) => p.path),
  );
  const bannerPath = profile.banner?.kind === "photo" ? profile.banner.value : null;
  const bannerUrl = useSignedUrls(BUCKETS.photos, bannerPath ? [bannerPath] : [])[0];
  const facts = [profile.age ? `${profile.age}` : null, profile.course, profile.year_level, profile.hall].filter(Boolean);

  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-xs font-bold tracking-wide text-muted uppercase">{c.profileSnapshot}</h4>
      <p className="font-bold">
        {profile.first_name ?? "—"}
        {facts.length > 0 && <span className="font-normal text-muted"> · {facts.join(" · ")}</span>}
      </p>
      {bannerUrl && (
        <figure className="flex flex-col gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bannerUrl} alt={c.bannerPhoto} className="h-28 w-full rounded-xl object-cover" />
          <figcaption className="text-xs text-muted">{c.bannerPhoto}</figcaption>
        </figure>
      )}
      {urls.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2">
          {urls.map((u, i) => (
            <li key={u}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Saved profile photo ${i + 1}`} className="aspect-[3/4] w-full rounded-xl object-cover" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{c.noPhotos}</p>
      )}
      {profile.prompts && profile.prompts.length > 0 && (
        <dl className="flex flex-col gap-2 text-sm">
          {profile.prompts.map((p) => (
            <div key={p.question}>
              <dt className="text-muted">{p.question}</dt>
              <dd className="font-semibold">{p.answer}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

export function Screenshots({ paths }: { paths: string[] }) {
  const urls = useSignedUrls(BUCKETS.evidence, paths);
  if (paths.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-xs font-bold tracking-wide text-muted uppercase">{c.screenshots}</h4>
      <ul className="grid grid-cols-3 gap-2">
        {urls.map((u, i) => (
          <li key={u}>
            <a href={u} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Screenshot ${i + 1}`} className="aspect-square w-full rounded-xl object-cover" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
