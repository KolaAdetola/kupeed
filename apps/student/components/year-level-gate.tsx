"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LEGAL_PATHS, REQUIRED_DOCUMENTS, copy, disablePush, getMyCampus, getYearStatus, setYearWaitlist, yearLabels } from "@campus/shared";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, Spinner } from "@/components/ui";

const c = copy.yearGate;

type State =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "error" }
  | { kind: "campus"; mode: "paused" | "prelaunch" | "notOpen"; school: string; phone: string | null; setupDone: boolean }
  | { kind: "closed"; userId: string; level: keyof typeof yearLabels; waitlisted: boolean };

/**
 * Wraps the signed-in screens. If this student's year level isn't open, they see a calm full-screen notice
 * instead of the app: no feed, no new matches. Their data stays. A failure to check lets them through,
 * because the database is what really enforces it (a closed level is out of every feed and can't chat).
 */
export function YearLevelGate({ children, flow = false }: { children: ReactNode; flow?: boolean }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = getSupabase();
      const { data } = await sb.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) return alive && setState({ kind: "ok" });
      try {
        const status = await getYearStatus(sb);
        if (!alive) return;
        // The campus comes first: a paused campus is quiet everywhere. A campus that is pre-launch or not open yet
        // shows its notice on the tab screens, but the setup screens (profile, verification) stay open so people can
        // get ready.
        const cs = status.campus_state ?? "live";
        const school = status.campus?.short_name ?? "your school";
        if (cs === "paused" || (!flow && (cs === "prelaunch" || cs === "setting_up" || cs === "requested"))) {
          const campus = await getMyCampus(sb).catch(() => null);
          const done = await sb.from("profiles").select("onboarding_completed_at").eq("id", userId).maybeSingle();
          return setState({
            kind: "campus",
            mode: cs === "paused" ? "paused" : cs === "prelaunch" ? "prelaunch" : "notOpen",
            school,
            phone: campus?.security_phone ?? null,
            setupDone: Boolean((done.data as { onboarding_completed_at: string | null } | null)?.onboarding_completed_at),
          });
        }
        setState(
          status.closed && status.year_level
            ? { kind: "closed", userId, level: status.year_level, waitlisted: status.waitlisted }
            : { kind: "ok" },
        );
      } catch {
        // Most likely the migration isn't applied yet, or a bad connection. Don't lock anyone out for that.
        if (alive) setState({ kind: "ok" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt, flow]);

  if (state.kind === "ok") return <>{children}</>;
  if (state.kind === "loading") return <Spinner />;
  if (state.kind === "error") {
    return (
      <div className="flex flex-col items-start gap-4 pt-6">
        <ErrorNote>{c.loadFailed}</ErrorNote>
        <Button onClick={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }}>{c.retry}</Button>
      </div>
    );
  }
  if (state.kind === "campus") {
    return <CampusNotice mode={state.mode} school={state.school} phone={state.phone} setupDone={state.setupDone} />;
  }
  return <ClosedNotice userId={state.userId} level={state.level} waitlisted={state.waitlisted} />;
}

/** The student's campus is paused, still pre-launch, or not open: a calm full-screen notice, with the way out. */
function CampusNotice({ mode, school, phone, setupDone }: { mode: "paused" | "prelaunch" | "notOpen"; school: string; phone: string | null; setupDone: boolean }) {
  const router = useRouter();
  const g = copy.campusGate;
  async function signOut() {
    const sb = getSupabase();
    const { data } = await sb.auth.getSession();
    if (data.session) await disablePush(sb, data.session.user.id).catch(() => {});
    await sb.auth.signOut();
    router.replace("/welcome");
    router.refresh();
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 pt-10 pb-8">
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">
          {mode === "paused" ? g.paused.title(school) : mode === "prelaunch" ? g.prelaunch.title(school) : g.notOpen.title(school)}
        </h1>
        <p className="text-muted">{mode === "paused" ? g.paused.body : mode === "prelaunch" ? g.prelaunch.body : g.notOpen.body}</p>
        {mode === "paused" && <p className="text-muted">{g.paused.body2}</p>}
        {mode === "prelaunch" && !setupDone && <p className="text-muted">{g.prelaunch.body2}</p>}
      </div>
      {phone && (
        <div className="flex flex-col gap-1 rounded-2xl bg-card p-4 shadow-soft">
          <p className="font-bold">{g.securityTitle}</p>
          <p className="text-sm text-muted">{g.securityBody}</p>
          <a href={`tel:${phone.replace(/[^+0-9]/g, "")}`} className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
            {phone}
          </a>
        </div>
      )}
      <div className="mt-auto flex flex-col gap-3">
        {mode === "prelaunch" && !setupDone && (
          <Button onClick={() => router.push("/onboarding")}>{g.prelaunch.finish}</Button>
        )}
        <Button variant="ghost" onClick={signOut}>
          {g.logOut}
        </Button>
        <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-2 text-sm">
          {REQUIRED_DOCUMENTS.map((d) => (
            <Link key={d} href={LEGAL_PATHS[d]} className="font-bold text-coral-text underline underline-offset-4">
              {copy.legal.docs[d].short}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

function ClosedNotice({ userId, level, waitlisted }: { userId: string; level: keyof typeof yearLabels; waitlisted: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(waitlisted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await setYearWaitlist(getSupabase(), userId, !on);
      setOn(!on);
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await disablePush(getSupabase(), userId).catch(() => {});
    await getSupabase().auth.signOut();
    router.replace("/welcome");
    router.refresh();
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 pt-10 pb-8">
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{c.title(level)}</h1>
        <p className="text-muted">{c.body}</p>
        <p className="text-muted">{c.body2}</p>
      </div>

      {on && (
        <p role="status" className="rounded-2xl bg-mint-tint px-4 py-3 text-sm font-semibold text-ink-fixed">
          {c.notified}
        </p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="mt-auto flex flex-col gap-3">
        <Button onClick={toggle} disabled={busy} variant={on ? "secondary" : "primary"}>
          {busy ? c.notifying : on ? c.stopNotify : c.notify}
        </Button>
        <Button variant="ghost" onClick={signOut}>
          {c.logOut}
        </Button>
        <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-2 text-sm">
          {REQUIRED_DOCUMENTS.map((d) => (
            <Link key={d} href={LEGAL_PATHS[d]} className="font-bold text-coral-text underline underline-offset-4">
              {copy.legal.docs[d].short}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
