"use client";

import { useEffect, useState } from "react";
import {
  copy,
  enablePush,
  formatCountdown,
  getPushState,
  msUntil,
  saveNotificationSetting,
  type PushState,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote } from "@/components/ui";

const c = copy.today.drop;
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** A sealed envelope that gives a little wiggle every few seconds. */
function Envelope() {
  return (
    <svg viewBox="0 0 64 48" className="scene-wiggle size-14 shrink-0" aria-hidden>
      <rect x="4" y="8" width="56" height="36" rx="7" className="fill-sunny" />
      <path d="M6 12 L32 31 L58 12" className="stroke-ink-fixed" strokeWidth="3" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="32" cy="31" r="6" className="fill-coral" />
      <path d="M32 28.5 l1.1 2.2 2.4.3-1.8 1.6.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.6 2.4-.3z" className="fill-cream" />
    </svg>
  );
}

/**
 * Counts down to the next batch (the time comes from the database: the last batch's time plus the refill hours, or the
 * start of tomorrow once today's cap is reached). When it reaches zero it asks for a refresh, which builds the next batch.
 * The reminder button turns on push for this device and makes sure the "picks are ready" notification is on.
 */
export function CountdownCard({
  userId,
  nextBatchAt,
  tomorrow,
  onDue,
}: {
  userId: string;
  nextBatchAt: string;
  tomorrow: boolean;
  onDue: () => void;
}) {
  const [now, setNow] = useState<Date | null>(null);
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    getPushState().then(setPush, () => setPush("unsupported"));
  }, []);

  // When the time comes, ask for the next batch (once per countdown).
  const left = now ? msUntil(nextBatchAt, now) : null;
  // (If this phone's clock runs ahead of the server's, the answer is still "not yet": ask again every 30 seconds.)
  const due = left === 0;
  useEffect(() => {
    if (!due) return;
    onDue();
    const t = window.setInterval(onDue, 30_000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only while the countdown is at zero
  }, [due, nextBatchAt]);

  async function remind() {
    if (!VAPID_PUBLIC_KEY) return;
    setBusy(true);
    setError(null);
    try {
      const sb = getSupabase();
      const state = await enablePush(sb, userId, VAPID_PUBLIC_KEY);
      if (state === "on") await saveNotificationSetting(sb, userId, "notify_daily_drop", true);
      setPush(state);
    } catch (e) {
      console.error(e);
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  }

  let reminder = null;
  if (push === "on") reminder = <p className="text-sm font-semibold text-mint-text">{c.reminderOn}</p>;
  else if (push === "needs_install") reminder = <p className="text-sm text-muted">{c.needsInstall}</p>;
  else if (push === "blocked") reminder = <p className="text-sm text-muted">{c.blocked}</p>;
  else if (push === "unsupported") reminder = <p className="text-sm text-muted">{c.unsupported}</p>;
  else if (push === "off" && VAPID_PUBLIC_KEY)
    reminder = (
      <Button onClick={remind} disabled={busy}>
        {busy ? c.reminding : c.remind}
      </Button>
    );

  return (
    <section aria-labelledby="drop-title" className="flex flex-col gap-3 rounded-3xl bg-card p-4 text-left shadow-soft">
      <div className="flex items-center gap-4">
        <Envelope />
        <div className="flex flex-col">
          <h2 id="drop-title" className="text-sm font-bold text-muted">
            {c.title}
          </h2>
          {/* The seconds change every second, so screen readers get the fixed sentence instead. */}
          <p className="font-display text-3xl leading-tight font-bold text-indigo tabular-nums dark:text-ink" aria-hidden>
            {now ? formatCountdown(left ?? 0) : " "}
          </p>
          <p className="text-xs text-muted">{tomorrow ? c.atTomorrow : c.at}</p>
        </div>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {reminder}
    </section>
  );
}
