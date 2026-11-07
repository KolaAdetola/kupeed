"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { copy, disablePush } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote } from "@/components/ui";

const c = copy.deleteAccount;

/**
 * A calm confirm for deleting your own account. It says exactly what goes and what stays, needs one deliberate tick,
 * then asks the delete-account Edge Function, which can only ever delete the person who is signed in.
 */
export function DeleteAccountSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const sb = getSupabase();
      await disablePush(sb, userId).catch(() => {}); // stop this phone's notifications first (best effort)
      const { data, error: fnError } = await sb.functions.invoke("delete-account", { method: "POST" });
      if (fnError || !data?.ok) {
        // A refusal for staff accounts comes back as a 403 with { error: "staff" }.
        let staff = false;
        try {
          const body = await (fnError as { context?: Response } | null)?.context?.json();
          staff = body?.error === "staff";
        } catch {
          /* no readable body */
        }
        throw new Error(staff ? c.staff : c.failed);
      }
      await sb.auth.signOut().catch(() => {});
      router.replace("/welcome");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message === c.staff ? c.staff : c.failed);
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={c.row}
      onClose={() => !busy && onClose()}
      footer={
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button variant="trust" disabled={!agreed || busy} onClick={remove}>
            {busy ? c.deleting : c.confirm}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {c.cancel}
          </Button>
        </>
      }
    >
      <h2 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.title}</h2>
      <p className="mt-2 text-muted">{c.intro}</p>
      <ul className="mt-3 flex flex-col gap-2 text-sm">
        {c.list.map((item) => (
          <li key={item} className="flex gap-2">
            <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-indigo dark:bg-ink" />
            {item}
          </li>
        ))}
      </ul>
      <label className="mt-5 flex min-h-12 items-start gap-3 text-sm font-semibold">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={busy} className="mt-0.5 size-6 shrink-0 accent-indigo" />
        {c.agree}
      </label>
    </BottomSheet>
  );
}
