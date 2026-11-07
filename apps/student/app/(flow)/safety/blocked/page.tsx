"use client";

import { useEffect, useState } from "react";
import { copy, getBlockedUsers, unblockUser, type BlockedPerson } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, Spinner } from "@/components/ui";
import { SafetyHeader } from "../safety-ui";

const c = copy.safetyCentre;

export default function BlockedPage() {
  const [people, setPeople] = useState<BlockedPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBlockedUsers(getSupabase()).then(setPeople, () => setFailed(true));
  }, []);

  async function unblock(id: string) {
    setBusy(id);
    setError(null);
    try {
      await unblockUser(getSupabase(), id);
      setPeople((cur) => cur?.filter((p) => p.user_id !== id) ?? cur);
    } catch {
      setError(c.blocked.failed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <SafetyHeader title={c.blocked.title} back="/safety" />
      <p className="text-muted">{c.blocked.intro}</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {failed ? (
        <ErrorNote>{c.loadFailed}</ErrorNote>
      ) : !people ? (
        <Spinner />
      ) : people.length === 0 ? (
        <p className="text-muted">{c.blocked.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {people.map((p) => (
            <li key={p.user_id} className="flex items-center justify-between gap-3 rounded-3xl bg-card p-4 shadow-soft">
              <span className="font-bold">{p.first_name ?? c.blocked.someone}</span>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => unblock(p.user_id)}
                className="min-h-11 px-2 font-bold text-indigo underline underline-offset-4 disabled:opacity-60 dark:text-ink"
              >
                {busy === p.user_id ? c.blocked.unblocking : c.blocked.unblock}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
