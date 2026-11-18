"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { copy, getTeamChat, markTeamChatRead, type TeamChat } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, Spinner } from "@/components/ui";
import { KupeedAvatar, KupeedTeamName } from "@/components/announcements/kupeed-avatar";
import { AnnouncementLink } from "@/components/announcements/announcement-link";

const c = copy.announcements;

const when = (iso: string) => new Date(iso).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * The pinned "Kupeed Team" conversation: announcements as messages. Read-only by design: no composer, no reactions, no games,
 * no report or unmatch menu (it isn't a match). Opening it marks everything read, which clears the dot on the Matches tab.
 */
export function TeamChatView() {
  const [chat, setChat] = useState<TeamChat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sb = getSupabase();
    getTeamChat(sb).then(
      (next) => {
        setChat(next);
        void markTeamChatRead(sb).catch(() => {});
      },
      () => setError(c.loadFailed),
    );
  }, []);

  // Open at the newest message.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat]);

  const firstNew = chat?.messages.findIndex((m) => chat.read_from && m.at > chat.read_from) ?? -1;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-surface">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col overflow-hidden">
        <header className="flex items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
          <Link
            href="/matches"
            aria-label={c.back}
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
          <KupeedAvatar className="size-11" />
          <h1 className="min-w-0 flex-1 font-display text-xl font-bold text-indigo dark:text-ink">
            <KupeedTeamName />
          </h1>
        </header>

        <div ref={listRef} role="log" aria-label={c.teamName} className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
          {error && <ErrorNote>{error}</ErrorNote>}
          {!chat && !error && <Spinner />}
          {chat && chat.messages.length === 0 && <p className="mt-10 text-center text-muted">{c.empty}</p>}
          {chat?.messages.map((m, i) => (
            <Fragment key={m.id}>
              {i === firstNew && (
                <p className="flex items-center gap-3 text-xs font-bold tracking-wider text-coral-text uppercase">
                  <span aria-hidden className="h-px flex-1 bg-line" />
                  {c.newDivider}
                  <span aria-hidden className="h-px flex-1 bg-line" />
                </p>
              )}
              <article aria-labelledby={`team-${m.id}`} className="flex max-w-[88%] flex-col gap-1.5 self-start rounded-3xl rounded-bl-lg bg-card p-4 shadow-soft">
                <h2 id={`team-${m.id}`} className="font-bold">
                  {m.title}
                </h2>
                <p className="text-sm whitespace-pre-wrap">{m.body}</p>
                {m.link_url && m.link_label && (
                  <AnnouncementLink
                    url={m.link_url}
                    label={m.link_label}
                    className="mt-1 inline-flex min-h-11 items-center self-start rounded-full bg-coral px-4 text-sm font-bold text-ink-fixed"
                  />
                )}
                <time dateTime={m.at} className="text-xs text-muted">
                  {when(m.at)}
                </time>
              </article>
            </Fragment>
          ))}
        </div>

        {/* Where a composer would be: a plain note instead. */}
        <p className="flex items-center justify-center gap-2 border-t border-line px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-sm text-muted">
          <Lock aria-hidden className="size-4 shrink-0" />
          {c.readOnly}
        </p>
      </div>
    </div>
  );
}
