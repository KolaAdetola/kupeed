"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { RULES, loadIdRequired, loadRules, saveIdRequired, saveRule, type RuleKey } from "./data";
import { Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;

export function RulesSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin";
  const [saved, setSaved] = useState<Record<RuleKey, number> | null>(null);
  const [draft, setDraft] = useState<Record<RuleKey, string>>({} as Record<RuleKey, string>);
  const [busy, setBusy] = useState<RuleKey | null>(null);
  const [idRequired, setIdRequired] = useState<boolean | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const rules = await loadRules(getSupabase());
      setSaved(rules);
      setIdRequired(await loadIdRequired(getSupabase()).catch(() => false));
      setDraft(Object.fromEntries(Object.entries(rules).map(([k, v]) => [k, String(v)])) as Record<RuleKey, string>);
    } catch {
      setError(c.loadFailed);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  async function save(rule: (typeof RULES)[number]) {
    const n = Number(draft[rule.key]);
    if (!Number.isInteger(n) || n < rule.min || n > rule.max) {
      setOk(null);
      return setError(c.rules.range(rule.min, rule.max));
    }
    setBusy(rule.key);
    setError(null);
    setOk(null);
    try {
      await saveRule(getSupabase(), rule.key, n, staff.user_id);
      setSaved((cur) => (cur ? { ...cur, [rule.key]: n } : cur));
      setOk(c.saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function toggleIdRequired() {
    if (idRequired === null) return;
    const next = !idRequired;
    setIdRequired(next);
    setError(null);
    setOk(null);
    try {
      await saveIdRequired(getSupabase(), next, staff.user_id);
      setOk(c.saved);
    } catch (e) {
      setIdRequired(!next);
      setError((e as Error).message);
    }
  }

  if (!saved) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;

  return (
    <div className="flex flex-col gap-4">
      <Intro>{c.rules.intro}</Intro>
      {!canEdit && <Intro>{c.readOnly(c.who.admins)}</Intro>}
      <Message ok={ok} error={error} />
      <ul className="flex flex-col gap-3">
        {RULES.map((rule) => {
          const text = c.rules[rule.key];
          const dirty = draft[rule.key] !== String(saved[rule.key]);
          return (
            <Row key={rule.key}>
              <div className="flex flex-col gap-1">
                <Label htmlFor={rule.key}>{text.label}</Label>
                <p className="text-sm text-muted">{text.hint}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id={rule.key}
                  type="number"
                  inputMode="numeric"
                  min={rule.min}
                  max={rule.max}
                  className="w-28"
                  disabled={!canEdit}
                  value={draft[rule.key] ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [rule.key]: e.target.value }))}
                />
                {canEdit && (
                  <Button disabled={!dirty || busy !== null} onClick={() => save(rule)}>
                    {busy === rule.key ? c.saving : c.save}
                  </Button>
                )}
              </div>
            </Row>
          );
        })}

        <Row>
          <div className="flex flex-col gap-1">
            <Label htmlFor="min_age">{c.rules.minAge.label}</Label>
            <p className="text-sm text-muted">{c.rules.minAge.hint}</p>
          </div>
          <Input id="min_age" className="w-28" value={c.rules.minAge.value} disabled readOnly />
        </Row>

        <Row>
          <div className="flex flex-col gap-1">
            <span id="require-id-label" className="text-sm font-bold">{c.rules.requireId.label}</span>
            <p className="text-sm text-muted">{c.rules.requireId.hint}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold">{idRequired ? c.rules.requireId.on : c.rules.requireId.off}</span>
            <button
              type="button"
              role="switch"
              aria-checked={idRequired === true}
              aria-labelledby="require-id-label"
              disabled={!canEdit || idRequired === null}
              onClick={toggleIdRequired}
              className={`relative h-8 w-13 shrink-0 rounded-full transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] disabled:opacity-60 ${idRequired ? "bg-mint" : "bg-outline"}`}
            >
              <span className={`absolute top-1 size-6 rounded-full bg-white transition-all ${idRequired ? "left-6" : "left-1"}`} />
            </button>
          </div>
        </Row>
      </ul>
    </div>
  );
}
