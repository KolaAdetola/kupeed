"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  LEGAL_PATHS,
  LEGAL_VERSIONS,
  copy,
  documentsToAccept,
  getMyConsents,
  hasAcceptedBefore,
  recordConsents,
  type LegalDocument,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, Spinner } from "@/components/ui";
import { AgreeToLegalLabel, ConsentCheckbox } from "@/components/consent-checkbox";

const c = copy.legal;

type State =
  | { kind: "loading" }
  | { kind: "ok" }
  | { kind: "error" }
  | { kind: "accept"; docs: LegalDocument[]; first: boolean; userId: string };

// Remembers who already passed the check, so moving between the tab and full-screen layouts doesn't ask again.
// Only read inside effects: on the server this module is shared between requests.
let clearedUserId: string | null = null;

/**
 * Wraps the signed-in screens. If the student hasn't accepted the CURRENT version of the terms, privacy
 * policy and community guidelines (a new account whose record failed to save, an older account, or a
 * document that has been updated since), they see an accept screen instead of the app.
 * RLS is the real boundary for data; this gate is about making sure agreement is on record.
 */
export function ConsentGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = getSupabase();
      const { data } = await sb.auth.getSession();
      const userId = data.session?.user.id;
      // Signed out: the proxy sends people to /welcome; nothing to gate here.
      if (!userId || userId === clearedUserId) return alive && setState({ kind: "ok" });
      try {
        const mine = await getMyConsents(sb);
        if (!alive) return;
        const docs = documentsToAccept(mine);
        if (docs.length === 0) {
          clearedUserId = userId;
          setState({ kind: "ok" });
        } else {
          setState({ kind: "accept", docs, first: !hasAcceptedBefore(mine), userId });
        }
      } catch {
        if (alive) setState({ kind: "error" });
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
        <ErrorNote>{c.gate.loadFailed}</ErrorNote>
        <Button
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        >
          {c.gate.retry}
        </Button>
      </div>
    );
  }
  return (
    <AcceptScreen
      docs={state.docs}
      first={state.first}
      userId={state.userId}
      onDone={() => {
        clearedUserId = state.userId;
        setState({ kind: "ok" });
      }}
    />
  );
}

function AcceptScreen({
  docs,
  first,
  userId,
  onDone,
}: {
  docs: LegalDocument[];
  first: boolean;
  userId: string;
  onDone: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await recordConsents(getSupabase(), userId, docs.map((document) => ({ document })));
      onDone();
    } catch {
      setError(c.gate.saveFailed);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 pt-4 pb-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">
          {first ? c.gate.firstTitle : c.gate.updatedTitle}
        </h1>
        <p className="text-muted">{first ? c.gate.firstBody : c.gate.updatedBody}</p>
      </div>

      <ul className="flex flex-col gap-3">
        {docs.map((d) => (
          <li key={d} className="flex flex-col gap-1 rounded-2xl bg-card p-4 shadow-soft">
            <span className="font-bold">{c.docs[d].title}</span>
            {!first && (
              <span className="text-sm text-muted">
                {c.changes[d]?.[LEGAL_VERSIONS[d]] ?? c.changesFallback}
              </span>
            )}
            <a href={LEGAL_PATHS[d]} target="_blank" rel="noopener" className="w-fit text-sm font-bold text-coral-text underline underline-offset-4">
              {c.gate.read}
            </a>
          </li>
        ))}
      </ul>

      {first && (
        <ConsentCheckbox checked={agreed} onChange={setAgreed}>
          <AgreeToLegalLabel />
        </ConsentCheckbox>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}

      <Button onClick={accept} disabled={busy || (first && !agreed)} className="mt-auto">
        {busy ? c.gate.accepting : c.gate.accept}
      </Button>
    </div>
  );
}
