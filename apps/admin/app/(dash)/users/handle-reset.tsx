"use client";

import { useState } from "react";
import { adminCopy, adminResetHandle } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/input";

const c = adminCopy.users.handleReset;

/** Take away an offensive handle. Audited by the database; the student gets a notice and can choose another straight away. */
export function HandleReset({ userId, handle, onDone }: { userId: string; handle: string; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reset() {
    if (note.trim().length < 3) return setError(c.needNote);
    setBusy(true);
    setError(null);
    try {
      await adminResetHandle(getSupabase(), userId, note.trim());
      onDone(c.done);
    } catch {
      setError(c.failed);
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="mt-2">
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          {c.button} (@{handle})
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-2 flex flex-col gap-3 rounded-2xl bg-sunk p-4">
      <h4 className="font-display text-lg font-semibold">{c.title}</h4>
      <p className="text-sm text-muted">{c.body}</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="handle-reset-note">{c.noteLabel}</Label>
        <Textarea id="handle-reset-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-coral-text">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={reset} disabled={busy}>
          {c.confirm}
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
          {c.cancel}
        </Button>
      </div>
    </div>
  );
}
