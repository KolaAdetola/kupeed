"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { APP_NAME, RpcError, copy, findByHandle, friendlyError, normalizeHandle, type HandleCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { HandleResult } from "@/components/handle/handle-result";
import { Spinner } from "@/components/ui";

const c = copy.handle;

type State =
  | { kind: "loading" }
  | { kind: "signedOut" }
  | { kind: "found"; card: HandleCard }
  | { kind: "none" }
  | { kind: "error"; text: string };

const cta = "flex h-14 items-center justify-center rounded-full font-bold";

/**
 * Signed out: a branded page with Open in Kupeed and Sign up, and no personal data at all (it is the same for a handle that
 * doesn't exist). Signed in: the same minimal card as Find by handle, through find_by_handle.
 */
export function HandleLanding({ handle }: { handle: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    const sb = getSupabase();
    (async () => {
      const { data } = await sb.auth.getUser();
      if (!alive) return;
      if (!data.user) return setState({ kind: "signedOut" });
      try {
        const card = await findByHandle(sb, normalizeHandle(handle));
        if (alive) setState(card ? { kind: "found", card } : { kind: "none" });
      } catch (e) {
        if (!alive) return;
        // A paused or unfinished account can't search: it sees the plain "open the app" page, not an error.
        if (e instanceof RpcError && e.code === "42501") return setState({ kind: "signedOut" });
        setState({ kind: "error", text: e instanceof RpcError && e.hint === "rate_limited" ? c.find.rateLimited : friendlyError(e, c.find.failed) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [handle]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-5 py-10">
      <p className="flex items-center gap-2 font-display text-xl font-bold text-indigo dark:text-ink">
        <ShieldCheck aria-hidden className="size-6" />
        {APP_NAME}
      </p>

      {state.kind === "loading" && <Spinner />}

      {state.kind === "signedOut" && (
        <div className="flex flex-col gap-4 rounded-[32px] bg-indigo p-6 text-cream">
          <h1 className="font-display text-2xl font-bold">{c.link.signedOutTitle}</h1>
          <p className="text-cream/90">{c.link.signedOutBody}</p>
          <Link href="/sign-in" className={`${cta} bg-coral text-ink-fixed`}>
            {c.link.open}
          </Link>
          <Link href="/sign-up" className={`${cta} ring-2 ring-cream/60`}>
            {c.link.signUp}
          </Link>
        </div>
      )}

      {state.kind === "found" && <HandleResult card={state.card} />}

      {state.kind === "none" && (
        <div className="flex flex-col gap-4">
          <p role="status" className="rounded-2xl bg-sunk p-4 font-semibold">
            {c.find.empty}
          </p>
          <Link href="/matches" className="font-bold text-coral-text underline underline-offset-4">
            {c.link.back}
          </Link>
        </div>
      )}

      {state.kind === "error" && <p role="alert" className="rounded-2xl bg-sunk p-4 font-semibold">{state.text}</p>}
    </main>
  );
}
