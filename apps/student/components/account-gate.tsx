"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LEGAL_PATHS, LEGAL_TOKENS, REQUIRED_DOCUMENTS, copy, disablePush } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, Spinner } from "@/components/ui";

const c = copy.accountGate;

type State =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "error" }
  | { kind: "blocked"; userId: string; banned: boolean; until: string | null; message: { title: string; body: string } | null };

/**
 * Wraps the signed-in screens. A student whose account is paused (suspended) or closed (banned) sees a calm
 * full-screen explanation instead of an app that quietly doesn't work, with the latest message from the safety team
 * and a way to log out. Tone is plain and serious. A failure to check lets them through: the database is what really
 * enforces it (a paused or closed account can't appear in feeds or send messages).
 */
export function AccountGate({ children }: { children: ReactNode }) {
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
        // RLS: a student can only ever read their own profile row and their own notices.
        const { data: p, error } = await sb.from("profiles").select("account_status, suspended_until").eq("id", userId).single();
        if (error) throw error;
        const banned = p.account_status === "banned";
        const until = p.suspended_until as string | null;
        const suspended = p.account_status === "suspended" && until !== null && Date.parse(until) > Date.now();
        if (!banned && !suspended) return alive && setState({ kind: "ok" });

        const { data: notices } = await sb
          .from("user_notices")
          .select("title, body")
          .eq("kind", "suspension")
          .order("created_at", { ascending: false })
          .limit(1);
        if (alive) setState({ kind: "blocked", userId, banned, until, message: (notices?.[0] as { title: string; body: string } | undefined) ?? null });
      } catch {
        if (alive) setState({ kind: "ok" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt]);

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
  return <Blocked {...state} />;
}

function Blocked({ userId, banned, until, message }: { userId: string; banned: boolean; until: string | null; message: { title: string; body: string } | null }) {
  const router = useRouter();

  async function signOut() {
    await disablePush(getSupabase(), userId).catch(() => {});
    await getSupabase().auth.signOut();
    router.replace("/welcome");
    router.refresh();
  }

  const date = until ? new Date(until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;

  return (
    <div role="alert" className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 pt-10 pb-8">
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{banned ? c.closedTitle : c.pausedTitle}</h1>
        {!banned && date && <p className="font-semibold">{c.pausedUntil(date)}</p>}
        <p className="text-muted">{banned ? c.closedBody : c.pausedBody}</p>
      </div>

      {message && (
        <section aria-labelledby="gate-msg" className="flex flex-col gap-1.5 rounded-3xl bg-card p-4 shadow-soft">
          <h2 id="gate-msg" className="text-xs font-bold tracking-wider text-muted uppercase">
            {c.latest}
          </h2>
          <p className="font-bold">{message.title}</p>
          <p className="text-sm text-muted">{message.body}</p>
        </section>
      )}

      <p className="text-sm text-muted">{c.contact(LEGAL_TOKENS.SUPPORT_EMAIL)}</p>

      <div className="mt-auto flex flex-col gap-3">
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
