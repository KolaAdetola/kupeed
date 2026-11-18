"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AtSign, BadgeCheck, Search, Sparkles } from "lucide-react";
import { copy, friendlyError, getMyConnectionRequests, getMyMatches, getPastChats, getTeamChatSummary, type ConnectionRequest, type MatchSummary, type PastChat, type TeamChatSummary } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { requestSignedUrls } from "@/lib/use-signed-urls";
import { ProfilePhoto } from "@/components/profile-photo";
import { MatchesSkeleton } from "@/components/skeletons";
import { ErrorNote, cx } from "@/components/ui";
import { FindSheet } from "@/components/handle/find-sheet";
import { RequestsSection } from "@/components/handle/requests-section";
import { KupeedAvatar, KupeedTeamName } from "@/components/announcements/kupeed-avatar";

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
  const [requests, setRequests] = useState<ConnectionRequest[]>([]);
  const [past, setPast] = useState<PastChat[]>([]);
  const [finding, setFinding] = useState(false);
  const [team, setTeam] = useState<TeamChatSummary | null>(null);
  const [query, setQuery] = useState("");

  const loadMatches = useCallback(() => {
    getMyMatches(getSupabase()).then(
      (list) => {
        // Start signing every visible thumbnail the moment the list arrives (one batch), before anything renders.
        requestSignedUrls(list.map((m) => m.other.photos[0]?.thumb ?? m.other.photos[0]?.path));
        setMatches(list);
      },
      (e) => setError(friendlyError(e)),
    );
  }, []);
  const loadRequests = useCallback(() => {
    // The inbox is an extra: if it can't load, the matches still show.
    getMyConnectionRequests(getSupabase()).then(
      (list) => {
        requestSignedUrls(list.map((r) => r.photo?.thumb ?? r.photo?.path));
        setRequests(list);
      },
      () => {},
    );
  }, []);

  const loadPast = useCallback(() => {
    // Past chats are read-only extras: if they can't load (or the migration isn't in yet), the matches still show.
    getPastChats(getSupabase()).then(
      (list) => {
        requestSignedUrls(list.map((m) => m.other.photos[0]?.thumb ?? m.other.photos[0]?.path));
        setPast(list);
      },
      () => {},
    );
  }, []);

  useEffect(() => {
    loadMatches();
    loadRequests();
    loadPast();
    // The pinned Kupeed Team chat. Not a match: it never counts toward matches or the cap. Hidden if it can't load.
    getTeamChatSummary(getSupabase()).then(setTeam, () => {});
  }, [loadMatches, loadRequests, loadPast]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!matches) return <MatchesSkeleton />;

  const needle = query.trim().toLowerCase();
  const shown = needle ? matches.filter((m) => m.other.first_name.toLowerCase().includes(needle)) : matches;
  const fresh = shown.filter((m) => m.is_new);
  const pastShown = needle ? past.filter((m) => m.other.first_name.toLowerCase().includes(needle)) : past;
  const chats = shown.filter((m) => !m.is_new);

  const avatar = (m: MatchSummary, size: string) => <ProfilePhoto photo={m.other.photos[0]} className={cx("rounded-full", size)} />;

  const toolbar = (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setFinding(true)}
        className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-sunk px-5 font-bold ring-2 ring-outline"
      >
        <AtSign aria-hidden className="size-5" /> {copy.handle.find.open}
      </button>
      {matches.length > 0 && (
        <label className="relative block">
          <span className="sr-only">{copy.handle.search.label}</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.handle.search.placeholder}
            maxLength={40}
            autoComplete="off"
            className="h-12 w-full rounded-full border-2 border-line bg-card pr-4 pl-11 text-base outline-none focus:border-indigo dark:focus:border-muted"
          />
        </label>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {toolbar}
      {team && !needle && (
        <Link
          href="/matches/team"
          className="flex min-h-16 items-center gap-3 rounded-3xl bg-card p-3 shadow-soft"
        >
          <KupeedAvatar className="size-14" />
          <span className="flex min-w-0 flex-1 flex-col">
            <KupeedTeamName className="font-bold" />
            <span className={cx("truncate text-sm", team.unread ? "font-semibold" : "text-muted")}>
              {team.last?.title ?? copy.announcements.teamPreviewEmpty}
            </span>
          </span>
          <span className="flex flex-col items-end gap-1.5">
            {team.last && <span className="text-xs text-muted">{timeAgo(team.last.at)}</span>}
            {team.unread > 0 && (
              <span className="flex size-5 items-center justify-center rounded-full bg-coral text-[11px] font-bold text-ink-fixed">
                {team.unread}
              </span>
            )}
          </span>
        </Link>
      )}
      <RequestsSection
        requests={requests}
        onChanged={() => {
          loadRequests();
          loadMatches();
        }}
      />
      {matches.length === 0 && (
        <div className="flex flex-col items-center gap-3 pt-6 text-center">
          <Sparkles aria-hidden className="size-10 text-sunny-deep" />
          <h2 className="font-display text-2xl font-bold">No matches yet</h2>
          <p className="text-muted">When you and someone both say Interested, they&rsquo;ll show up here.</p>
        </div>
      )}
      {needle && matches.length > 0 && shown.length === 0 && pastShown.length === 0 && (
        <p role="status" className="text-center text-muted">
          {copy.handle.search.none}
        </p>
      )}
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
                  <Link href={`/matches/${m.match_id}`} className="inline-flex min-h-11 items-center">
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
      {pastShown.length > 0 && (
        // Ended matches: read-only. No preview, no unread count, no profile link, just that it ended.
        <section className="flex flex-col gap-1">
          <h2 className="mb-1 text-xs font-bold tracking-wider text-muted uppercase">{copy.chat.pastChats.title}</h2>
          <ul>
            {pastShown.map((m) => (
              <li key={m.match_id}>
                <Link
                  href={`/matches/${m.match_id}`}
                  aria-label={copy.chat.pastChats.open(m.other.first_name)}
                  className="flex min-h-16 items-center gap-3 py-2.5"
                >
                  <ProfilePhoto photo={m.other.photos[0]} className="size-14 shrink-0 rounded-full opacity-70" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-bold">{m.other.first_name}</span>
                    <span className="truncate text-sm text-muted">{copy.chat.pastChats.ended}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {finding && <FindSheet onClose={() => setFinding(false)} />}
    </div>
  );
}
