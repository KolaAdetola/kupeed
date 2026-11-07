"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, Sparkles } from "lucide-react";
import { copy, getMyMatches, type MatchSummary } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { Character } from "@/components/illustrations";
import { MatchesSkeleton } from "@/components/skeletons";
import { ErrorNote, cx } from "@/components/ui";

function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return new Date(iso).toLocaleDateString("en-NG", { weekday: "short" });
}

export function MatchesList() {
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMyMatches(getSupabase()).then(setMatches, (e: Error) => setError(e.message));
  }, []);

  const thumbs = useSignedUrls((matches ?? []).map((m) => m.other.photos[0]?.thumb ?? m.other.photos[0]?.path));

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!matches) return <MatchesSkeleton />;

  const fresh = matches.filter((m) => m.is_new);
  const chats = matches.filter((m) => !m.is_new);

  if (matches.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 pt-10 text-center">
        <Sparkles aria-hidden className="size-10 text-sunny-deep" />
        <h2 className="font-display text-2xl font-bold">No matches yet</h2>
        <p className="text-muted">When you and someone both say Interested, they&rsquo;ll show up here.</p>
      </div>
    );
  }

  const avatar = (m: MatchSummary, size: string) => {
    const p = m.other.photos[0];
    const src = p ? thumbs[p.thumb ?? p.path] : undefined;
    return (
      <span className={cx("flex shrink-0 items-end justify-center overflow-hidden rounded-full bg-sunny", size)}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="size-full object-cover" />
        ) : (
          <Character body="#2EC4A6" skin="#C68B5E" className="h-[90%]" />
        )}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {fresh.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-bold tracking-wider text-muted uppercase">New · say hi first</h2>
          <ul className="flex gap-4 overflow-x-auto pb-1">
            {fresh.map((m) => (
              <li key={m.match_id}>
                <div className="flex flex-col items-center gap-1.5 text-sm font-bold">
                  <Link href={`/matches/${m.match_id}/profile`} aria-label={copy.profileView.openProfile(m.other.first_name)} className="rounded-full p-1 ring-3 ring-coral">
                    {avatar(m, "size-16")}
                  </Link>
                  <Link href={`/matches/${m.match_id}`} className="min-h-6">
                    {m.other.first_name}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          <p className="rounded-2xl bg-sunny-tint px-4 py-3 text-sm font-semibold text-ink-fixed">
            New matches fade after 7 quiet days. No pressure, it just keeps things real.
          </p>
        </section>
      )}

      {chats.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className="mb-1 text-xs font-bold tracking-wider text-muted uppercase">Conversations</h2>
          <ul>
            {chats.map((m) => (
              <li key={m.match_id}>
                <div className="flex min-h-16 items-center gap-3 py-2.5">
                  <Link href={`/matches/${m.match_id}/profile`} aria-label={copy.profileView.openProfile(m.other.first_name)} className="shrink-0">
                    {avatar(m, "size-14")}
                  </Link>
                  <Link href={`/matches/${m.match_id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 font-bold">
                      {m.other.first_name}
                      {m.other.verified && <BadgeCheck aria-label="Verified" className="size-4 fill-mint text-ink-fixed" />}
                    </span>
                    <span className={cx("truncate text-sm", m.unread ? "font-semibold" : "text-muted")}>
                      {m.last_message?.from_me && "You: "}
                      {m.last_message?.kind === "sticker" ? "Sent a sticker" : m.last_message?.kind === "meetup" ? copy.meetup.lastMessage : m.last_message?.kind === "game_invite" || m.last_message?.kind === "game_result" || m.last_message?.kind === "couple_request" ? m.last_message.body : m.last_message?.body}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1.5">
                    <span className="text-xs text-muted">{m.last_message_at && timeAgo(m.last_message_at)}</span>
                    {m.unread > 0 && (
                      <span className="flex size-5 items-center justify-center rounded-full bg-coral text-[11px] font-bold text-ink-fixed">
                        {m.unread}
                      </span>
                    )}
                  </span>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
