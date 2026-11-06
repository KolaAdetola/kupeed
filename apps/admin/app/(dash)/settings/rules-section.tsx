"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { RULES, loadRules, saveRule, type RuleKey } from "./data";
import { Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;

export function RulesSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin";
  const [saved, setSaved] = useState<Record<RuleKey, number> | null>(null);
  const [draft, setDraft] = useState<Record<RuleKey, string>>({} as Record<RuleKey, string>);
  const [busy, setBusy] = useState<RuleKey | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const rules = await loadRules(getSupabase());
      setSaved(rules);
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
      </ul>
    </div>
  );
}
