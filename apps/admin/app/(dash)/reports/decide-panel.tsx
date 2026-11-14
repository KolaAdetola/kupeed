"use client";

import { useState } from "react";
import { adminCopy, moderateReport } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Label, Textarea, Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useStaff } from "@/components/staff-gate";
import { EscalatePanel } from "./escalate-panel";
import type { ReportRow } from "./data";

const c = adminCopy.reports.actions;
type Action = "dismiss" | "warn" | "suspend" | "ban";
const ACTIONS: Action[] = ["dismiss", "warn", "suspend", "ban"];

/**
 * Dismiss / warn / suspend / ban. Every decision needs a note for the audit log,
 * and the heavy ones (suspend, ban) take a second click to confirm.
 */
export function DecidePanel({ report, onDone }: { report: ReportRow; onDone: (message: string) => void }) {
  const staff = useStaff();
  const canBan = staff.role === "admin" || staff.role === "safety_lead";
  // A campus representative can dismiss or warn. Suspending and banning are the safety team's: they escalate instead.
  const isRep = staff.role === "campus_rep";
  const gone = report.reported_id === null; // the reported account was deleted: only dismiss makes sense

  const [action, setAction] = useState<Action>("dismiss");
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [notify, setNotify] = useState(true);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmLabel =
    action === "suspend" ? c.confirmSuspend(days) : action === "ban" ? c.confirmBan : action === "warn" ? c.confirmWarn : c.confirmDismiss;
  const needsConfirm = action === "suspend" || action === "ban";

  function validate(): string | null {
    if (note.trim().length < 3) return c.needNote;
    if (action === "suspend" && !(Number.isInteger(days) && days >= 1 && days <= 365)) return c.needDays;
    return null;
  }

  async function submit() {
    const problem = validate();
    if (problem) {
      setError(problem);
      setArmed(false);
      return;
    }
    if (needsConfirm && !armed) {
      setError(null);
      setArmed(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await moderateReport(getSupabase(), report.id, action, note.trim(), action === "suspend" ? days : undefined, notify);
      onDone(c.done(report.ref, c.outcomes[action]));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setArmed(false);
    }
  }

  return (
    <section aria-labelledby="decide-title" className="flex flex-col gap-4 rounded-2xl bg-sunk p-4">
      <h3 id="decide-title" className="font-display text-xl font-semibold text-indigo dark:text-ink">
        {c.title}
      </h3>

      <div role="radiogroup" aria-label={c.title} className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-2">
        {ACTIONS.map((a) => {
          const disabled = (a !== "dismiss" && gone) || (a === "ban" && !canBan) || (isRep && (a === "suspend" || a === "ban"));
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={action === a}
              disabled={disabled}
              onClick={() => {
                setAction(a);
                setArmed(false);
                setError(null);
              }}
              className={cn(
                "flex flex-col gap-0.5 rounded-xl p-3 text-left ring-2 disabled:opacity-50",
                action === a ? "bg-card ring-indigo dark:ring-ink" : "bg-card ring-line",
              )}
            >
              <span className="font-bold">{c[a].label}</span>
              <span className="text-xs text-muted">
                {isRep && (a === "suspend" || a === "ban") ? adminCopy.escalate.repLimited : a === "ban" && !canBan ? c.banRestricted : c[a].hint}
              </span>
            </button>
          );
        })}
      </div>

      {action === "suspend" && (
        <div className="flex max-w-48 flex-col gap-1.5">
          <Label htmlFor="days">{c.days}</Label>
          <Input
            id="days"
            type="number"
            min={1}
            max={365}
            inputMode="numeric"
            value={days}
            onChange={(e) => {
              setDays(Number(e.target.value));
              setArmed(false);
            }}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="note">{c.note}</Label>
        <Textarea
          id="note"
          rows={3}
          placeholder={c.notePlaceholder}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setArmed(false);
          }}
        />
      </div>

      {report.reporter_id && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="mt-1 size-4" />
          <span className="flex flex-col">
            <span className="font-bold">{c.notify}</span>
            <span className="text-muted">{c.notifyHint}</span>
          </span>
        </label>
      )}

      {error && (
        <p role="alert" className="rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant={needsConfirm ? "destructive" : "default"} disabled={busy} onClick={submit}>
          {busy ? c.saving : armed ? confirmLabel : needsConfirm ? c[action].label : confirmLabel}
        </Button>
        {armed && !busy && (
          <Button variant="ghost" onClick={() => setArmed(false)}>
            {c.cancel}
          </Button>
        )}
      </div>
      {isRep && <p className="text-sm text-muted">{adminCopy.escalate.repHint}</p>}
      <EscalatePanel report={report} onDone={onDone} />
    </section>
  );
}
