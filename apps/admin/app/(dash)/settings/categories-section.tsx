"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy, type Severity } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { addCategory, loadCategories, saveCategory, type Category } from "./data";
import { Checkbox, Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;
const k = c.categories;
const SEVERITIES: Severity[] = ["low", "medium", "high"];
const SLUG = /^[a-z0-9_]{2,40}$/;

export function CategoriesSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin" || staff.role === "safety_lead";
  const [items, setItems] = useState<Category[] | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await loadCategories(getSupabase()));
    } catch {
      setError(c.loadFailed);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  if (!items) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;

  const activeCount = items.filter((i) => i.is_active).length;

  return (
    <div className="flex flex-col gap-4">
      <Intro>{k.intro}</Intro>
      {!canEdit && <Intro>{c.readOnly(c.who.adminsAndLeads)}</Intro>}
      <Message ok={ok} error={error} />
      <ul className="flex flex-col gap-3">
        {items.map((cat) => (
          <CategoryRow
            key={cat.id}
            cat={cat}
            canEdit={canEdit}
            isLastActive={cat.is_active && activeCount === 1}
            onResult={async (message, err) => {
              setOk(message);
              setError(err);
              if (!err) await load();
            }}
          />
        ))}
      </ul>
      {canEdit && (
        <AddCategory
          nextSort={Math.max(0, ...items.map((i) => i.sort)) + 10}
          onResult={async (message, err) => {
            setOk(message);
            setError(err);
            if (!err) await load();
          }}
        />
      )}
    </div>
  );
}

type Result = (ok: string | null, error: string | null) => void | Promise<void>;

function CategoryRow({
  cat,
  canEdit,
  isLastActive,
  onResult,
}: {
  cat: Category;
  canEdit: boolean;
  isLastActive: boolean;
  onResult: Result;
}) {
  const [label, setLabel] = useState(cat.label);
  const [severity, setSeverity] = useState(cat.default_severity);
  const [urgent, setUrgent] = useState(cat.page_on_call);
  const [active, setActive] = useState(cat.is_active);
  const [busy, setBusy] = useState(false);

  const dirty = label !== cat.label || severity !== cat.default_severity || urgent !== cat.page_on_call || active !== cat.is_active;

  async function save() {
    if (label.trim().length < 3) return onResult(null, k.labelInvalid);
    if (isLastActive && !active) return onResult(null, k.noneActive);
    setBusy(true);
    try {
      await saveCategory(getSupabase(), cat.id, {
        label: label.trim(),
        default_severity: severity,
        page_on_call: urgent,
        is_active: active,
      });
      await onResult(c.saved, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`label-${cat.id}`}>{k.label}</Label>
          <Input id={`label-${cat.id}`} disabled={!canEdit} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`sev-${cat.id}`}>{k.severity}</Label>
          <Select id={`sev-${cat.id}`} disabled={!canEdit} value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {adminCopy.reports.severity[s]}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Checkbox checked={urgent} disabled={!canEdit} onChange={setUrgent}>
          {k.urgent}
        </Checkbox>
        <Checkbox checked={active} disabled={!canEdit} onChange={setActive}>
          {k.active}
        </Checkbox>
        <span className="font-mono text-xs text-muted">{cat.slug}</span>
        {canEdit && (
          <Button className="ml-auto" disabled={!dirty || busy} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        )}
      </div>
    </Row>
  );
}

function AddCategory({ nextSort, onResult }: { nextSort: number; onResult: Result }) {
  const [slug, setSlug] = useState("");
  const [label, setLabel] = useState("");
  const [severity, setSeverity] = useState<Severity>("low");
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!SLUG.test(slug)) return onResult(null, k.slugInvalid);
    if (label.trim().length < 3) return onResult(null, k.labelInvalid);
    setBusy(true);
    try {
      await addCategory(getSupabase(), { slug, label: label.trim(), default_severity: severity, page_on_call: urgent }, nextSort);
      setSlug("");
      setLabel("");
      setSeverity("low");
      setUrgent(false);
      await onResult(k.created, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="add-category" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-line p-4">
      <h3 id="add-category" className="font-display text-lg font-semibold text-indigo dark:text-ink">
        {k.add}
      </h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-label">{k.label}</Label>
          <Input id="new-label" value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-slug">{k.slug}</Label>
          <Input id="new-slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          <p className="text-xs text-muted">{k.slugHint}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-sev">{k.severity}</Label>
          <Select id="new-sev" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {adminCopy.reports.severity[s]}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox checked={urgent} onChange={setUrgent}>
          {k.urgent}
        </Checkbox>
        <Button className="ml-auto" disabled={busy} onClick={create}>
          {busy ? c.saving : k.create}
        </Button>
      </div>
    </section>
  );
}
