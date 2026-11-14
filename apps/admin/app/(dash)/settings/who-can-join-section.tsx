"use client";

import { useCallback, useEffect, useState } from "react";
import { YEAR_LEVELS, adminCopy, yearLabels, type YearLevel } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { ChooseCampus, useCampus } from "@/components/campus-context";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { loadYearOverview, loadYearSettings, saveCampusYearLevels, saveSetting, type YearOverview, type YearSettings } from "./data";
import { Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;
const w = adminCopy.whoCanJoin;

function Switch({ checked, onChange, labelledBy, disabled }: { checked: boolean; onChange: () => void; labelledBy: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={onChange}
      className={cn("relative h-8 w-13 shrink-0 rounded-full transition-colors disabled:opacity-60", checked ? "bg-mint" : "bg-outline")}
    >
      <span className={cn("absolute top-1 size-6 rounded-full bg-white transition-all", checked ? "left-6" : "left-1")} />
    </button>
  );
}

/** Which year levels can use Kupeed. Turning one off asks first and says how many students it hides. */
export function WhoCanJoinSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin" || staff.role === "safety_lead";
  const adminOnly = staff.role === "admin"; // the session date and the ID flag are admin-only settings
  const { campusId, campus, reload } = useCampus();
  const [overview, setOverview] = useState<YearOverview | null>(null);
  const [settings, setSettings] = useState<YearSettings | null>(null);
  const [date, setDate] = useState("");
  const [confirm, setConfirm] = useState<{ level: YearLevel; closing: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const sb = getSupabase();
      if (!campusId) return;
      const [o, s] = await Promise.all([loadYearOverview(sb, campusId), loadYearSettings(sb)]);
      setOverview(o);
      setSettings(s);
      setDate(s.advanceDate);
    } catch {
      setError(c.loadFailed);
    }
  }, [campusId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and when the campus changes
    setOverview(null);
    load();
  }, [load]);

  async function applyChange() {
    if (!confirm || !overview) return;
    const next = confirm.closing
      ? overview.allowed.filter((l) => l !== confirm.level)
      : YEAR_LEVELS.filter((l) => l === confirm.level || overview.allowed.includes(l));
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      // The levels are this campus's own rule now (the app-wide rule is only the fallback for a campus without one).
      if (!campusId || !campus) throw new Error(c.loadFailed);
      await saveCampusYearLevels(getSupabase(), campusId, campus.settings, next);
      setOverview({ ...overview, allowed: next });
      reload();
      setOk(w.saved);
      setConfirm(null);
    } catch (e) {
      // The database explains itself (for example, at least one level has to stay open).
      setError((e as Error).message || w.failed);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  async function saveOther(key: "year_advance_date" | "require_id_for_restricted_levels", value: string | boolean) {
    setError(null);
    setOk(null);
    try {
      await saveSetting(getSupabase(), key, value, staff.user_id);
      setOk(w.saved);
      setSettings((s) => (s ? (key === "year_advance_date" ? { ...s, advanceDate: String(value) } : { ...s, restrictedFlag: Boolean(value) }) : s));
    } catch (e) {
      setError((e as Error).message || w.failed);
      await load();
    }
  }

  // Only admins and safety leads can see or change this (the database function refuses everyone else).
  if (!canEdit) return <Intro>{w.readOnly}</Intro>;
  if (!campusId) return <ChooseCampus />;
  if (!overview || !settings) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;

  return (
    <div className="flex flex-col gap-4">
      <Intro>{w.intro}</Intro>
      {!canEdit && <Intro>{w.readOnly}</Intro>}
      <Message ok={ok} error={error} />

      <ul className="flex flex-col gap-3">
        {YEAR_LEVELS.map((level) => {
          const open = overview.allowed.includes(level);
          const id = `year-${level}`;
          return (
            <Row key={level} className="flex-row items-center justify-between gap-4">
              <div className="flex flex-col">
                <span id={id} className="font-bold">
                  {level} <span className="font-normal text-muted">· {yearLabels[level]}</span>
                </span>
                <span className="text-sm text-muted">{w.people(overview.counts[level] ?? 0)}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold">{open ? w.open : w.closed}</span>
                <Switch checked={open} labelledBy={id} disabled={!canEdit} onChange={() => setConfirm({ level, closing: open })} />
              </div>
            </Row>
          );
        })}
      </ul>

      {overview.waitlist > 0 && <Intro>{w.waitlist(overview.waitlist)}</Intro>}

      <ul className="flex flex-col gap-3">
        <Row>
          <div className="flex flex-col gap-1">
            <Label htmlFor="advance-date">{w.advance.label}</Label>
            <p className="text-sm text-muted">{w.advance.hint}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input id="advance-date" type="date" className="w-44" disabled={!adminOnly} value={date} onChange={(e) => setDate(e.target.value)} />
            {adminOnly && (
              <Button disabled={!date || date === settings.advanceDate} onClick={() => saveOther("year_advance_date", date)}>
                {c.save}
              </Button>
            )}
          </div>
        </Row>
        <Row className="flex-row items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span id="restricted-label" className="text-sm font-bold">{w.restricted.label}</span>
            <p className="text-sm text-muted">{w.restricted.hint}</p>
          </div>
          <Switch
            checked={settings.restrictedFlag}
            labelledBy="restricted-label"
            disabled={!adminOnly}
            onChange={() => saveOther("require_id_for_restricted_levels", !settings.restrictedFlag)}
          />
        </Row>
      </ul>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-indigo-deep/60 p-4">
          <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body" className="flex w-full max-w-md flex-col gap-4 rounded-3xl bg-surface p-6 shadow-lifted">
            <h2 id="confirm-title" className="font-display text-xl font-semibold">{w.confirm(confirm.level, confirm.closing)}</h2>
            <p id="confirm-body" className="text-sm">
              {confirm.closing ? w.confirmClose(confirm.level, overview.counts[confirm.level] ?? 0) : w.confirmOpen(confirm.level)}
            </p>
            <div className="flex gap-2">
              <Button variant={confirm.closing ? "destructive" : "default"} disabled={busy} onClick={applyChange}>
                {busy ? c.saving : w.confirm(confirm.level, confirm.closing)}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>
                {w.cancel}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
