"use client";

import { useState } from "react";
import { CAMPUS_STATUSES, YEAR_LEVELS, adminCopy, adminSeedCampusQuestions, adminUpdateCampus, type AdminCampus, type CampusStatus } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { useCampus } from "@/components/campus-context";
import { Checkbox, Intro, Message } from "../settings/section-ui";

const c = adminCopy.campuses;
const f = c.fields;

const numberOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

/**
 * One campus's details. Everyone who can open this tab edits the names, city, security number and colours; admins also
 * change the status, email domains, time zone and the per-campus rules. Every save goes through a function that checks
 * who you are, and the change is written to the audit log.
 */
export function DetailsTab({ campus, isAdmin }: { campus: AdminCampus; isAdmin: boolean }) {
  const { reload } = useCampus();
  const [name, setName] = useState(campus.name);
  const [short, setShort] = useState(campus.short_name);
  const [city, setCity] = useState(campus.city ?? "");
  const [phone, setPhone] = useState(campus.security_phone ?? "");
  const [primary, setPrimary] = useState(campus.theme.primary ?? "");
  const [accent, setAccent] = useState(campus.theme.accent ?? "");
  const [logo, setLogo] = useState(campus.theme.logo_url ?? "");
  const [status, setStatus] = useState<CampusStatus>(campus.status);
  const [domains, setDomains] = useState(campus.email_domains.join("\n"));
  const [timezone, setTimezone] = useState(campus.timezone);
  const [levelsOwn, setLevelsOwn] = useState(campus.settings.allowed_year_levels !== undefined);
  const [levels, setLevels] = useState<string[]>(campus.settings.allowed_year_levels ?? ["300L", "400L", "500L", "PG"]);
  const [sla, setSla] = useState(campus.settings.verification_sla_hours?.toString() ?? "");
  const [daily, setDaily] = useState(campus.settings.daily_suggestions?.toString() ?? "");
  const [quota, setQuota] = useState(campus.settings.invite_quota?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setOk(null);
    setError(null);
    const theme: Record<string, string> = {};
    if (primary.trim()) theme.primary = primary.trim();
    if (accent.trim()) theme.accent = accent.trim();
    if (logo.trim()) theme.logo_url = logo.trim();
    const patch: Record<string, unknown> = { name: name.trim(), short_name: short.trim(), city: city.trim() || null, security_phone: phone.trim() || null, theme };
    if (isAdmin) {
      const settings: Record<string, unknown> = {};
      if (levelsOwn) settings.allowed_year_levels = levels;
      const s = numberOrNull(sla);
      const d = numberOrNull(daily);
      const q = numberOrNull(quota);
      if (s !== null) settings.verification_sla_hours = s;
      if (d !== null) settings.daily_suggestions = d;
      if (q !== null) settings.invite_quota = q;
      Object.assign(patch, { status, email_domains: domains.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), timezone: timezone.trim(), settings });
    }
    try {
      await adminUpdateCampus(getSupabase(), campus.id, patch);
      setOk(c.saved);
      reload();
    } catch (e) {
      setError((e as Error).message || c.saveFailed);
    } finally {
      setBusy(false);
    }
  }

  async function seed() {
    setBusy(true);
    setOk(null);
    setError(null);
    try {
      const n = await adminSeedCampusQuestions(getSupabase(), campus.id);
      setOk(n > 0 ? c.seed.done(n) : c.seed.none);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, hint?: string, extra?: { max?: number; placeholder?: string }) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} maxLength={extra?.max} placeholder={extra?.placeholder} onChange={(e) => set(e.target.value)} />
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {!isAdmin && <Intro>{c.repNote}</Intro>}
      <Message ok={ok} error={error} />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-4">
        {field("cd-name", f.name, name, setName, undefined, { max: 120 })}
        {field("cd-short", f.shortName, short, setShort, f.shortHint, { max: 30 })}
        {field("cd-city", f.city, city, setCity, undefined, { max: 60 })}
        {field("cd-phone", f.securityPhone, phone, setPhone, f.securityHint, { max: 20 })}
        {field("cd-primary", f.primary, primary, setPrimary, f.colorHint, { max: 7, placeholder: "#1a2b3c" })}
        {field("cd-accent", f.accent, accent, setAccent, undefined, { max: 7, placeholder: "#ff6b6b" })}
        {field("cd-logo", f.logo, logo, setLogo, f.logoHint, { max: 260, placeholder: "https://" })}
      </div>

      {isAdmin && (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cd-status">{f.status}</Label>
              <Select id="cd-status" value={status} onChange={(e) => setStatus(e.target.value as CampusStatus)}>
                {CAMPUS_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {c.statuses[s]}
                  </option>
                ))}
              </Select>
              <p className="text-xs text-muted">{c.statusHints[status]}</p>
            </div>
            {field("cd-tz", f.timezone, timezone, setTimezone)}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cd-domains">{f.domains}</Label>
            <Textarea id="cd-domains" rows={3} value={domains} onChange={(e) => setDomains(e.target.value)} />
            <p className="text-xs text-muted">{f.domainsHint}</p>
          </div>

          <fieldset className="flex flex-col gap-4 rounded-2xl bg-sunk p-4">
            <legend className="px-1 font-display text-lg font-semibold text-indigo dark:text-ink">{c.settings.title}</legend>
            <Intro>{c.settings.hint}</Intro>
            <div className="flex flex-col gap-2">
              <Checkbox checked={levelsOwn} onChange={setLevelsOwn}>
                {c.settings.levels}
              </Checkbox>
              {!levelsOwn && <p className="text-xs text-muted">{c.settings.levelsUse}</p>}
              {levelsOwn && (
                <div className="flex flex-wrap gap-4">
                  {YEAR_LEVELS.map((l) => (
                    <Checkbox key={l} checked={levels.includes(l)} onChange={(on) => setLevels((cur) => (on ? [...cur, l] : cur.filter((x) => x !== l)))}>
                      {l}
                    </Checkbox>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-4">
              {field("cd-sla", c.settings.sla, sla, setSla, undefined, { max: 3, placeholder: "24" })}
              {field("cd-daily", c.settings.daily, daily, setDaily, undefined, { max: 2, placeholder: "3" })}
              {field("cd-quota", c.settings.quota, quota, setQuota, undefined, { max: 3, placeholder: "50" })}
            </div>
          </fieldset>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy} onClick={save}>
          {busy ? c.saving : c.save}
        </Button>
        <Button variant="outline" disabled={busy} onClick={seed}>
          {c.seed.button}
        </Button>
        <p className="text-xs text-muted">{c.seed.hint}</p>
      </div>
    </div>
  );
}
