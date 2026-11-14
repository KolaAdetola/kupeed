"use client";

import { useState } from "react";
import { adminCopy, escalateReport } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/input";
import type { ReportRow } from "./data";

const c = adminCopy.escalate;

/** Hand a report to the safety team. Open to every role that can see the report; it only adds a flag and an audit line. */
export function EscalatePanel({ report, onDone }: { report: ReportRow; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (report.escalated_at) return <p className="text-sm font-semibold text-muted">{c.badge}</p>;

  async function send() {
    if (note.trim().length < 3) return setError(c.needNote);
    setBusy(true);
    setError(null);
    try {
      await escalateReport(getSupabase(), report.id, note.trim());
      onDone(c.done);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          {c.button}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-line">
      <h4 className="font-bold">{c.title}</h4>
      <p className="text-sm text-muted">{c.body}</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="escalate-note">{c.note}</Label>
        <Textarea id="escalate-note" rows={3} placeholder={c.placeholder} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button disabled={busy} onClick={send}>
          {busy ? c.sending : c.submit}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {adminCopy.reports.actions.cancel}
        </Button>
      </div>
    </div>
  );
}
