"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { checkIn, copy, getDueCheckIn, type DueCheckIn } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, buttonClass } from "@/components/ui";

const c = copy.meetup.checkIn;
const POLL_MS = 60_000;

/**
 * "All good?" The app asks once a meetup is over, so someone the student shared the plan with can see they
 * got home safely. It stays until they answer. (Push notifications for this come later.) Calm on purpose.
 */
export function CheckInBanner() {
  const [due, setDue] = useState<DueCheckIn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [later, setLater] = useState<string | null>(null); // plan id the student chose to answer later

  const refresh = useCallback(async () => {
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getSession();
      if (!data.session) return setDue(null);
      setDue(await getDueCheckIn(sb));
    } catch {
      /* not signed in yet, offline, or the migration isn't applied: no banner */
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount, then on a timer
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  async function confirm() {
    if (!due) return;
    setBusy(true);
    setError(false);
    try {
      await checkIn(getSupabase(), due.plan_id);
      setDue(null);
      refresh(); // another plan may be waiting
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!due || later === due.plan_id) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <section
        role="region"
        aria-label={c.title}
        className="pointer-events-auto flex w-full max-w-md flex-col gap-3 rounded-3xl bg-indigo p-4 text-cream shadow-lifted"
      >
        <div className="flex items-start gap-3">
          <ShieldCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-mint" />
          <div className="flex flex-col gap-0.5">
            <h2 className="font-display text-xl font-bold">{c.title}</h2>
            <p className="text-sm text-cream/90">{c.body(due.first_name)}</p>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-cream">
            {c.failed}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="primary" className="h-12 flex-1 rounded-2xl px-4 text-base" disabled={busy} onClick={confirm}>
            {busy ? c.saving : c.button}
          </Button>
          <Link href="/safety" className={buttonClass("secondary", "h-12 flex-1 rounded-2xl px-4 text-base")}>
            {c.help}
          </Link>
        </div>
        <button
          type="button"
          onClick={() => setLater(due.plan_id)}
          className="min-h-11 self-start text-sm font-bold text-cream underline underline-offset-4"
        >
          {c.later}
        </button>
      </section>
    </div>
  );
}
