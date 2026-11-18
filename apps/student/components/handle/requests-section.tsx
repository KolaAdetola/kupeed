"use client";

import { useState } from "react";
import Link from "next/link";
import { copy, friendlyError, markInstallMoment, markPushMoment, respondConnectionRequest, type ConnectionRequest } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ProfilePhoto } from "@/components/profile-photo";
import { ErrorNote } from "@/components/ui";
import { ProfileSheet } from "./profile-sheet";

const c = { ...copy.handle.requests, seeProfile: copy.handle.profile.see };

/** People who found you by your handle and asked to connect. Only first name, photo, course and year: nothing else, no counts. */
export function RequestsSection({ requests, onChanged }: { requests: ConnectionRequest[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, { text: string; matchId?: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  async function answer(r: ConnectionRequest, accept: boolean) {
    setBusy(r.id);
    setError(null);
    try {
      const res = await respondConnectionRequest(getSupabase(), r.id, accept);
      setDone((d) => ({ ...d, [r.id]: { text: accept ? c.accepted(r.first_name) : c.declined, matchId: res.match_id } }));
      if (accept) {
        markInstallMoment("match");
        markPushMoment();
        onChanged();
      }
    } catch (e) {
      setError(friendlyError(e, c.failed));
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  if (requests.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="requests-h">
      <div className="flex flex-col gap-0.5">
        <h2 id="requests-h" className="text-xs font-bold tracking-wider text-muted uppercase">
          {c.title}
        </h2>
        <p className="text-sm text-muted">{c.intro}</p>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <ul className="flex flex-col gap-3">
        {requests.map((r) => {
          const finished = done[r.id];
          const meta = [r.course, r.year_level].filter(Boolean).join(" · ");
          return (
            <li key={r.id} className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft">
              <div className="flex items-center gap-3">
                <ProfilePhoto photo={r.photo} className="size-14 shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-bold">{r.first_name}</span>
                  {meta && <span className="truncate text-sm text-muted">{meta}</span>}
                </div>
                {!finished && (
                  <button type="button" aria-haspopup="dialog" onClick={() => setViewing(r.user_id)} className="min-h-11 shrink-0 px-2 text-sm font-bold text-coral-text underline underline-offset-4">
                    {c.seeProfile}
                  </button>
                )}
              </div>
              {finished ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p role="status" className="text-sm font-semibold">
                    {finished.text}
                  </p>
                  {finished.matchId && (
                    <Link href={`/matches/${finished.matchId}`} className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
                      {c.openChat}
                    </Link>
                  )}
                </div>
              ) : (
                <div className="flex gap-3">
                  <button type="button" disabled={busy === r.id} onClick={() => answer(r, true)} className="h-12 flex-1 rounded-full bg-coral font-bold text-ink-fixed disabled:opacity-60">
                    {c.accept}
                  </button>
                  <button type="button" disabled={busy === r.id} onClick={() => answer(r, false)} className="h-12 flex-1 rounded-full bg-sunk font-bold ring-2 ring-outline disabled:opacity-60">
                    {c.decline}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {viewing && <ProfileSheet userId={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}
