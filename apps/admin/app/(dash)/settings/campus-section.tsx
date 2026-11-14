"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy, formatPlanTime } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { ChooseCampus, useCampus } from "@/components/campus-context";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  addEvent,
  addPoll,
  loadCampusCounts,
  loadCampusRow,
  loadEvents,
  loadPolls,
  saveEvent,
  savePoll,
  saveSecurityPhone,
  type AdminEvent,
  type AdminPoll,
  type CampusCounts,
} from "./data";
import { Checkbox, Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;
const k = adminCopy.campusAdmin;

/** A time typed in the browser ("2026-11-20T18:00") is a Lagos time: the campus has no daylight saving. */
const lagosIso = (local: string) => (local ? `${local}:00+01:00` : null);
const words = (text: string) => text.split(",").map((t) => t.trim()).filter(Boolean);

type Result = (ok: string | null, error: string | null) => void | Promise<void>;

/** What students see in the Campus tab: the security number, Kupeed Socials and the first-social vote. */
export function CampusSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin" || staff.role === "safety_lead" || staff.role === "campus_rep";
  const { campusId } = useCampus();
  const [campus, setCampus] = useState<{ id: string; name: string; security_phone: string | null } | null>(null);
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [polls, setPolls] = useState<AdminPoll[]>([]);
  const [counts, setCounts] = useState<CampusCounts>({ events: {}, polls: {} });
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!campusId) return;
    try {
      const sb = getSupabase();
      const [cm, ev, po, ct] = await Promise.all([loadCampusRow(sb, campusId), loadEvents(sb, campusId), loadPolls(sb, campusId), loadCampusCounts(sb, campusId)]);
      setCampus(cm);
      setEvents(ev);
      setPolls(po);
      setCounts(ct);
    } catch {
      setError(c.loadFailed);
    }
  }, [campusId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and when the campus changes
    setEvents(null);
    load();
  }, [load]);

  if (!campusId) return <ChooseCampus />;
  if (!events) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;

  const onResult: Result = async (message, err) => {
    setOk(message);
    setError(err);
    if (!err) await load();
  };

  return (
    <div className="flex flex-col gap-6">
      <Intro>{k.intro}</Intro>
      {!canEdit && <Intro>{c.readOnly(c.who.adminsAndLeads)}</Intro>}
      <Message ok={ok} error={error} />

      <SecurityPhone campus={campus} canEdit={canEdit} onResult={onResult} />

      <section aria-labelledby="events-title" className="flex flex-col gap-3">
        <h3 id="events-title" className="font-display text-lg font-semibold text-indigo dark:text-ink">{k.events.title}</h3>
        {events.length === 0 && <Intro>{k.events.empty}</Intro>}
        <ul className="flex flex-col gap-3">
          {events.map((e) => (
            <EventRow key={e.id} event={e} going={counts.events[e.id] ?? 0} canEdit={canEdit} onResult={onResult} />
          ))}
        </ul>
        {canEdit && campus && <AddEvent campusId={campus.id} onResult={onResult} />}
      </section>

      <section aria-labelledby="poll-title" className="flex flex-col gap-3">
        <h3 id="poll-title" className="font-display text-lg font-semibold text-indigo dark:text-ink">{k.poll.title}</h3>
        <Intro>{k.poll.hint}</Intro>
        {polls.length === 0 && <Intro>{k.poll.none}</Intro>}
        <ul className="flex flex-col gap-3">
          {polls.map((p) => (
            <PollRow key={p.id} poll={p} votes={counts.polls[p.id] ?? []} canEdit={canEdit} onResult={onResult} />
          ))}
        </ul>
        {canEdit && campus && <AddPoll campusId={campus.id} onResult={onResult} />}
      </section>
    </div>
  );
}

function SecurityPhone({ campus, canEdit, onResult }: { campus: { id: string; security_phone: string | null } | null; canEdit: boolean; onResult: Result }) {
  const [phone, setPhone] = useState(campus?.security_phone ?? "");
  const [busy, setBusy] = useState(false);
  if (!campus) return <Intro>{k.security.noCampus}</Intro>;
  const dirty = phone.trim() !== (campus.security_phone ?? "");

  async function save() {
    const value = phone.trim();
    if (value && !/^[+0-9 ()-]{5,20}$/.test(value)) return onResult(null, k.security.invalid);
    setBusy(true);
    try {
      await saveSecurityPhone(getSupabase(), campus!.id, value || null);
      await onResult(c.saved, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="security-title" className="flex flex-col gap-2 rounded-2xl bg-sunk p-4">
      <h3 id="security-title" className="font-display text-lg font-semibold text-indigo dark:text-ink">{k.security.title}</h3>
      <p className="text-sm text-muted">{k.security.hint}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="security-phone">{k.security.label}</Label>
          <Input id="security-phone" type="tel" className="w-56" disabled={!canEdit} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        {canEdit && (
          <Button disabled={!dirty || busy} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        )}
      </div>
    </section>
  );
}

function EventRow({ event, going, canEdit, onResult }: { event: AdminEvent; going: number; canEdit: boolean; onResult: Result }) {
  const [status, setStatus] = useState(event.status);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await saveEvent(getSupabase(), event.id, { status });
      await onResult(c.saved, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row className="flex-row flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col">
        <span className="font-bold">{event.title}</span>
        <span className="text-sm text-muted">
          {event.venue} · {formatPlanTime(event.starts_at)} · {k.events.going(going)}
          {event.capacity ? ` / ${event.capacity}` : ""}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Label htmlFor={`ev-status-${event.id}`} className="sr-only">{k.events.status}</Label>
        <Select id={`ev-status-${event.id}`} disabled={!canEdit} value={status} onChange={(e) => setStatus(e.target.value as AdminEvent["status"])}>
          {(["draft", "published", "cancelled"] as const).map((s) => (
            <option key={s} value={s}>{k.events.statuses[s]}</option>
          ))}
        </Select>
        {canEdit && (
          <Button disabled={status === event.status || busy} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        )}
      </div>
    </Row>
  );
}

function AddEvent({ campusId, onResult }: { campusId: string; onResult: Result }) {
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [price, setPrice] = useState("0");
  const [capacity, setCapacity] = useState("");
  const [description, setDescription] = useState("");
  const [stickers, setStickers] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (title.trim().length < 3 || venue.trim().length < 2 || !starts) return onResult(null, k.events.invalid);
    if (ends && ends <= starts) return onResult(null, k.events.endsInvalid);
    const list = words(stickers);
    if (list.length > 4) return onResult(null, k.events.tooManyStickers);
    setBusy(true);
    try {
      await addEvent(getSupabase(), {
        campus_id: campusId,
        title: title.trim(),
        venue: venue.trim(),
        description: description.trim(),
        starts_at: lagosIso(starts)!,
        ends_at: lagosIso(ends),
        price_naira: Math.max(0, Math.floor(Number(price) || 0)),
        capacity: capacity ? Math.max(1, Math.floor(Number(capacity))) : null,
        stickers: list,
        status: "published",
      });
      setTitle(""); setVenue(""); setStarts(""); setEnds(""); setPrice("0"); setCapacity(""); setDescription(""); setStickers("");
      await onResult(k.events.added, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="add-event" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-line p-4">
      <h4 id="add-event" className="font-display text-base font-semibold text-indigo dark:text-ink">{k.events.add}</h4>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
        <Field id="ev-title" label={k.events.name}><Input id="ev-title" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field id="ev-venue" label={k.events.venue}><Input id="ev-venue" maxLength={80} value={venue} onChange={(e) => setVenue(e.target.value)} /></Field>
        <Field id="ev-starts" label={k.events.starts}><Input id="ev-starts" type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} /></Field>
        <Field id="ev-ends" label={k.events.ends}><Input id="ev-ends" type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} /></Field>
        <Field id="ev-price" label={k.events.price}><Input id="ev-price" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field id="ev-cap" label={k.events.capacity}><Input id="ev-cap" type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} /></Field>
      </div>
      <Field id="ev-desc" label={k.events.description}><Textarea id="ev-desc" maxLength={600} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <Field id="ev-stickers" label={k.events.stickers}>
        <Input id="ev-stickers" value={stickers} onChange={(e) => setStickers(e.target.value)} aria-describedby="ev-stickers-hint" />
        <p id="ev-stickers-hint" className="text-xs text-muted">{k.events.stickersHint}</p>
      </Field>
      <Button className="self-start" disabled={busy} onClick={create}>
        {busy ? c.saving : k.events.add}
      </Button>
    </section>
  );
}

function PollRow({ poll, votes, canEdit, onResult }: { poll: AdminPoll; votes: number[]; canEdit: boolean; onResult: Result }) {
  const [active, setActive] = useState(poll.is_active);
  const [busy, setBusy] = useState(false);
  const total = votes.reduce((a, b) => a + b, 0);

  async function save() {
    setBusy(true);
    try {
      await savePoll(getSupabase(), poll.id, { is_active: active });
      await onResult(c.saved, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row>
      <div className="flex flex-col gap-1">
        <span className="font-bold">{poll.title}</span>
        <span className="text-sm text-muted">{k.poll.closes}: {formatPlanTime(poll.closes_at)} · {k.poll.votes(total)}</span>
        <ul className="text-sm">
          {poll.options.map((o, i) => (
            <li key={o}>{o}: {votes[i] ?? 0}</li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Checkbox checked={active} disabled={!canEdit} onChange={setActive}>{k.poll.active}</Checkbox>
        {canEdit && (
          <Button className="ml-auto" disabled={active === poll.is_active || busy} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        )}
      </div>
    </Row>
  );
}

function AddPoll({ campusId, onResult }: { campusId: string; onResult: Result }) {
  const [title, setTitle] = useState("Vote on the first Kupeed Social");
  const [options, setOptions] = useState("");
  const [closes, setCloses] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    const list = words(options);
    if (title.trim().length < 3 || list.length < 2 || list.length > 4 || !closes || Date.parse(lagosIso(closes)!) <= Date.now()) {
      return onResult(null, k.poll.invalid);
    }
    setBusy(true);
    try {
      await addPoll(getSupabase(), { campus_id: campusId, title: title.trim(), options: list, closes_at: lagosIso(closes)!, is_active: true });
      setOptions("");
      setCloses("");
      await onResult(k.poll.added, null);
    } catch (e) {
      await onResult(null, (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="add-poll" className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-line p-4">
      <h4 id="add-poll" className="font-display text-base font-semibold text-indigo dark:text-ink">{k.poll.add}</h4>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
        <Field id="poll-title-in" label={k.poll.question}><Input id="poll-title-in" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field id="poll-closes" label={k.poll.closes}><Input id="poll-closes" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} /></Field>
      </div>
      <Field id="poll-options" label={k.poll.options}>
        <Input id="poll-options" value={options} onChange={(e) => setOptions(e.target.value)} aria-describedby="poll-options-hint" />
        <p id="poll-options-hint" className="text-xs text-muted">{k.poll.optionsHint}</p>
      </Field>
      <Button className="self-start" disabled={busy} onClick={create}>
        {busy ? c.saving : k.poll.add}
      </Button>
    </section>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
