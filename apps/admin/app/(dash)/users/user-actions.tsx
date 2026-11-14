"use client";

import { useState } from "react";
import { adminCopy, moderateUser, type AccountStatus, type UserAction } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const c = adminCopy.users.actions;

/** Which actions make sense for each account state. */
const AVAILABLE: Record<AccountStatus, UserAction[]> = {
  active: ["note", "warn", "suspend", "ban"],
  suspended: ["note", "warn", "unsuspend", "ban"],
  banned: ["note", "unban"],
};
const ADMIN_ONLY: UserAction[] = ["ban", "unban"];
const NEEDS_CONFIRM: UserAction[] = ["suspend", "unsuspend", "ban", "unban"];

export function UserActions({
  userId,
  status,
  onDone,
}: {
  userId: string;
  status: AccountStatus;
  onDone: (message: string) => void;
}) {
  const staff = useStaff();
  const senior = staff.role === "admin" || staff.role === "safety_lead";
  // A campus representative can leave a note or warn. Suspending and banning are the safety team's.
  const actions = AVAILABLE[status].filter((a) => staff.role !== "campus_rep" || a === "note" || a === "warn");

  const [action, setAction] = useState<UserAction>("note");
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsConfirm = NEEDS_CONFIRM.includes(action);
  const confirmLabel = action === "suspend" ? c.confirm.suspend(days) : c.confirm[action];

  async function submit() {
    if (note.trim().length < 3) {
      setError(c.needNote);
      setArmed(false);
      return;
    }
    if (action === "suspend" && !(Number.isInteger(days) && days >= 1 && days <= 365)) {
      setError(c.needDays);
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
      await moderateUser(getSupabase(), userId, action, note.trim(), { days: action === "suspend" ? days : undefined });
      onDone(c.done[action]);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      setArmed(false);
    }
  }

  return (
    <section aria-labelledby="user-actions-title" className="flex flex-col gap-4 rounded-2xl bg-sunk p-4">
      <h3 id="user-actions-title" className="font-display text-xl font-semibold text-indigo dark:text-ink">
        {c.title}
      </h3>

      <div role="radiogroup" aria-label={c.title} className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-2">
        {actions.map((a) => {
          const disabled = ADMIN_ONLY.includes(a) && !senior;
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
              <span className="text-xs text-muted">{disabled ? c.restricted : c[a].hint}</span>
            </button>
          );
        })}
      </div>

      {action === "suspend" && (
        <div className="flex max-w-48 flex-col gap-1.5">
          <Label htmlFor="user-days">{c.days}</Label>
          <Input
            id="user-days"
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
        <Label htmlFor="user-note">{c.noteLabel}</Label>
        <Textarea
          id="user-note"
          rows={3}
          placeholder={c.notePlaceholder}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setArmed(false);
          }}
        />
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant={needsConfirm ? "destructive" : "default"} disabled={busy} onClick={submit}>
          {busy ? c.saving : armed || !needsConfirm ? confirmLabel : c[action].label}
        </Button>
        {armed && !busy && (
          <Button variant="ghost" onClick={() => setArmed(false)}>
            {c.cancel}
          </Button>
        )}
      </div>
    </section>
  );
}
