"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, CheckCircle2, Clock, MapPin, ShieldCheck } from "lucide-react";
import { APP_NAME, copy, formatPlanTime, getSharedPlan, type SharedPlan } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, Spinner } from "@/components/ui";

const c = copy.meetup.shared;
const REFRESH_MS = 60_000;

type State = { kind: "loading" } | { kind: "error" } | { kind: "missing" } | { kind: "ready"; plan: SharedPlan };

/**
 * What a trusted friend sees. It shows only what the link was made for: who is meeting whom, where, when,
 * and whether they've checked in. A calm indigo card, no sign-in, nothing else about either person.
 */
export function SharedPlanView({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const plan = await getSharedPlan(getSupabase(), token);
      setState(plan ? { kind: "ready", plan } : { kind: "missing" });
    } catch {
      // Keep showing the last good plan if a refresh fails.
      setState((cur) => (cur.kind === "ready" ? cur : { kind: "error" }));
    }
  }, [token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount, then every minute
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-5 py-10">
      <p className="flex items-center gap-2 font-display text-xl font-bold text-indigo dark:text-ink">
        <ShieldCheck aria-hidden className="size-6" />
        {APP_NAME}
      </p>

      {state.kind === "loading" && <Spinner label={c.loading} />}

      {state.kind === "error" && (
        <div className="flex flex-col items-start gap-4 rounded-[32px] bg-indigo p-6 text-cream">
          <p>{c.failed}</p>
          <Button variant="primary" className="h-12 rounded-2xl text-base" onClick={() => { setState({ kind: "loading" }); load(); }}>
            {c.retry}
          </Button>
        </div>
      )}

      {state.kind === "missing" && (
        <div className="flex flex-col gap-3 rounded-[32px] bg-indigo p-6 text-cream">
          <h1 className="font-display text-2xl font-bold">{c.missingTitle}</h1>
          <p className="text-cream/90">{c.missingBody}</p>
        </div>
      )}

      {state.kind === "ready" && <Details plan={state.plan} />}

      <p className="text-sm text-muted">{c.footer}</p>
    </main>
  );
}

function Details({ plan }: { plan: SharedPlan }) {
  const when = formatPlanTime(plan.starts_at);
  const checkInWhen = formatPlanTime(plan.check_in_at);
  return (
    <section aria-labelledby="plan-title" className="flex flex-col gap-5 rounded-[32px] bg-indigo p-6 text-cream shadow-lifted">
      <div className="flex flex-col gap-1">
        <h1 id="plan-title" className="font-display text-3xl leading-tight font-bold">
          {c.title(plan.sharer_first_name)}
        </h1>
        <p className="text-cream/90">{c.intro(plan.sharer_first_name)}</p>
      </div>

      <dl className="flex flex-col gap-4">
        <Fact label={c.meeting}>
          <span className="flex items-center gap-1.5">
            {plan.match_first_name}
            {plan.match_verified && (
              <>
                <BadgeCheck aria-hidden className="size-5 shrink-0 fill-mint text-ink-fixed" />
                <span className="sr-only">{c.verified}</span>
              </>
            )}
          </span>
        </Fact>
        <Fact label={c.place} icon={<MapPin aria-hidden className="size-5" />}>
          {plan.spot_name}
        </Fact>
        <Fact label={c.when} icon={<Clock aria-hidden className="size-5" />}>
          {when}
        </Fact>
      </dl>

      <p
        role="status"
        className="flex items-start gap-3 rounded-2xl bg-white/10 px-4 py-3 font-semibold"
      >
        <CheckCircle2 aria-hidden className={plan.checked_in ? "mt-0.5 size-5 shrink-0 text-mint" : "mt-0.5 size-5 shrink-0 text-cream/60"} />
        <span>
          {plan.checked_in ? c.checkedIn(plan.sharer_first_name) : c.waiting(plan.sharer_first_name)}
          {!plan.checked_in && <span className="block text-sm font-normal text-cream/80">{c.checkInAt(plan.sharer_first_name, checkInWhen)}</span>}
        </span>
      </p>
    </section>
  );
}

function Fact({ label, icon, children }: { label: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-bold tracking-wider text-cream/70 uppercase">{label}</dt>
      <dd className="flex items-center gap-2 text-lg font-bold">
        {icon}
        {children}
      </dd>
    </div>
  );
}
