"use client";

import { useCallback, useEffect, useState } from "react";
import { SPOT_ICONS, adminCopy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { ChooseCampus, useCampus } from "@/components/campus-context";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { addSpot, loadCampuses, loadSpots, saveSpot, type AdminSpot } from "./data";
import { Checkbox, Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;
const k = adminCopy.meetupSpots;

const parseTags = (text: string) =>
  text
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

type Result = (ok: string | null, error: string | null) => void | Promise<void>;

/** The places students can pick when they plan a first meet. Admins and safety leads manage them. */
export function SpotsSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin" || staff.role === "safety_lead" || staff.role === "campus_rep";
  const { campusId } = useCampus();
  const [items, setItems] = useState<AdminSpot[] | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!campusId) return;
    try {
      setItems(await loadSpots(getSupabase(), campusId));
    } catch {
      setError(c.loadFailed);
    }
  }, [campusId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  if (!campusId) return <ChooseCampus />;
  if (!items) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;

  const onResult: Result = async (message, err) => {
    setOk(message);
    setError(err);
    if (!err) await load();
  };

  return (
    <div className="flex flex-col gap-4">
      <Intro>{k.intro}</Intro>
      {!canEdit && <Intro>{c.readOnly(c.who.adminsAndLeads)}</Intro>}
      <Message ok={ok} error={error} />
      {items.length === 0 && <Intro>{k.empty}</Intro>}
      <ul className="flex flex-col gap-3">
        {items.map((s) => (
          <SpotRow key={s.id} spot={s} canEdit={canEdit} onResult={onResult} />
        ))}
      </ul>
      {canEdit && <AddSpot campusId={campusId} nextSort={Math.max(0, ...items.map((i) => i.sort)) + 10} onResult={onResult} />}
    </div>
  );
}

function SpotRow({ spot, canEdit, onResult }: { spot: AdminSpot; canEdit: boolean; onResult: Result }) {
  const [name, setName] = useState(spot.name);
  const [description, setDescription] = useState(spot.description);
  const [tags, setTags] = useState(spot.tags.join(", "));
  const [icon, setIcon] = useState(spot.icon);
  const [active, setActive] = useState(spot.is_active);
  const [sponsored, setSponsored] = useState(spot.is_sponsored);
  const [deal, setDeal] = useState(spot.deal ?? "");
  const [busy, setBusy] = useState(false);

  const dirty =
    name !== spot.name || description !== spot.description || tags !== spot.tags.join(", ") || icon !== spot.icon || active !== spot.is_active || sponsored !== spot.is_sponsored || deal !== (spot.deal ?? "");

  async function save() {
    if (name.trim().length < 2 || name.trim().length > 60) return onResult(null, k.nameInvalid);
    const list = parseTags(tags);
    if (list.length > 4) return onResult(null, k.tooManyTags);
    setBusy(true);
    try {
      await saveSpot(getSupabase(), spot.id, { name: name.trim(), description: description.trim(), tags: list, icon, is_active: active, is_sponsored: sponsored, deal: sponsored && deal.trim() ? deal.trim() : null });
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
          <Label htmlFor={`spot-name-${spot.id}`}>{k.name}</Label>
          <Input id={`spot-name-${spot.id}`} disabled={!canEdit} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`spot-icon-${spot.id}`}>{k.icon}</Label>
          <Select id={`spot-icon-${spot.id}`} disabled={!canEdit} value={icon} onChange={(e) => setIcon(e.target.value)}>
            {SPOT_ICONS.map((i) => (
              <option key={i} value={i}>
                {k.icons[i]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`spot-desc-${spot.id}`}>{k.description}</Label>
          <Input id={`spot-desc-${spot.id}`} disabled={!canEdit} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`spot-tags-${spot.id}`}>{k.tags}</Label>
          <Input id={`spot-tags-${spot.id}`} disabled={!canEdit} value={tags} onChange={(e) => setTags(e.target.value)} aria-describedby={`spot-tags-hint-${spot.id}`} />
          <p id={`spot-tags-hint-${spot.id}`} className="text-xs text-muted">
            {k.tagsHint}
          </p>
        </div>
      </div>
      {sponsored && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`spot-deal-${spot.id}`}>{adminCopy.campusAdmin.spotsExtra.deal}</Label>
          <Input id={`spot-deal-${spot.id}`} disabled={!canEdit} maxLength={60} value={deal} onChange={(e) => setDeal(e.target.value)} aria-describedby={`spot-deal-hint-${spot.id}`} />
          <p id={`spot-deal-hint-${spot.id}`} className="text-xs text-muted">{adminCopy.campusAdmin.spotsExtra.dealHint}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Checkbox checked={active} disabled={!canEdit} onChange={setActive}>
          {k.active}
        </Checkbox>
        <Checkbox checked={sponsored} disabled={!canEdit} onChange={setSponsored}>
          {adminCopy.campusAdmin.spotsExtra.sponsored}
        </Checkbox>
        {canEdit && (
          <Button className="ml-auto" disabled={!dirty || busy} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        )}
      </div>
    </Row>
  );
}

function AddSpot({ campusId, nextSort, onResult }: { campusId: string | null; nextSort: number; onResult: Result }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [icon, setIcon] = useState<string>("map-pin");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (name.trim().length < 2 || name.trim().length > 60) return onResult(null, k.nameInvalid);
    const list = parseTags(tags);
    if (list.length > 4) return onResult(null, k.tooManyTags);
    setBusy(true);
    try {
      const sb = getSupabase();
      // The first spot on a campus has nothing to copy the campus from, so ask for the campus list.
      const campus = campusId ?? (await loadCampuses(sb))[0]?.id ?? null;
      if (!campus) return onResult(null, k.noCampus);
      await addSpot(sb, { campus_id: campus, name: name.trim(), description: description.trim(), tags: list, icon }, nextSort);
      setName("");
      setDescription("");
      setTags("");
      setIcon("map-pin");
      await onResult(k.added, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="add-spot" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-line p-4">
      <h3 id="add-spot" className="font-display text-lg font-semibold text-indigo dark:text-ink">
        {k.add}
      </h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-spot-name">{k.name}</Label>
          <Input id="new-spot-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-spot-icon">{k.icon}</Label>
          <Select id="new-spot-icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
            {SPOT_ICONS.map((i) => (
              <option key={i} value={i}>
                {k.icons[i]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-spot-desc">{k.description}</Label>
          <Input id="new-spot-desc" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-spot-tags">{k.tags}</Label>
          <Input id="new-spot-tags" value={tags} onChange={(e) => setTags(e.target.value)} aria-describedby="new-spot-tags-hint" />
          <p id="new-spot-tags-hint" className="text-xs text-muted">
            {k.tagsHint}
          </p>
        </div>
      </div>
      <Button className="self-start" disabled={busy || name.trim().length < 2} onClick={create}>
        {busy ? c.saving : k.add}
      </Button>
    </section>
  );
}
