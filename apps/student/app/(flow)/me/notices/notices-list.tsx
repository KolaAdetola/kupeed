"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { copy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, Spinner, cx } from "@/components/ui";

const c = copy.notices;

type Notice = { id: string; kind: keyof typeof c.kinds; title: string; body: string; created_at: string; read_at: string | null };

/** Messages from the safety team. Opening the screen marks them read. Calm and plain: nothing here is a score or a streak. */
export function NoticesList() {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = getSupabase();
        const { data, error } = await sb.from("user_notices").select("id, kind, title, body, created_at, read_at").order("created_at", { ascending: false }).limit(50);
        if (error) throw error;
        if (!alive) return;
        const rows = (data ?? []) as Notice[];
        setNotices(rows);
        // Mark what was just shown as read. They keep their "New" tag on this visit.
        if (rows.some((n) => !n.read_at)) await sb.from("user_notices").update({ read_at: new Date().toISOString() }).is("read_at", null);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center gap-3">
        <Link href="/me" aria-label={copy.profileView.back} className="flex size-12 shrink-0 items-center justify-center rounded-full bg-card text-indigo shadow-soft dark:text-ink">
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.title}</h1>
      </header>
      <p className="text-muted">{c.intro}</p>

      {failed ? (
        <div className="flex flex-col gap-3">
          <ErrorNote>{c.loadFailed}</ErrorNote>
          <Button onClick={() => { setFailed(false); setNotices(null); setAttempt((n) => n + 1); }}>{c.retry}</Button>
        </div>
      ) : !notices ? (
        <Spinner />
      ) : notices.length === 0 ? (
        <p className="text-muted">{c.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {notices.map((n) => (
            <li key={n.id} className="flex flex-col gap-1.5 rounded-3xl bg-card p-4 shadow-soft">
              <span className="flex items-center justify-between gap-3 text-xs font-bold text-muted">
                <span className="uppercase tracking-wider">{c.kinds[n.kind] ?? c.kinds.info}</span>
                <span className="flex items-center gap-2">
                  {!n.read_at && <span className={cx("rounded-full bg-coral-tint px-2 py-0.5 text-[11px] text-ink-fixed")}>{c.new}</span>}
                  {new Date(n.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </span>
              </span>
              <h2 className="font-bold">{n.title}</h2>
              <p className="text-sm whitespace-pre-line text-muted">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
