"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  createAnnouncement,
  deleteAnnouncement,
  formatWhen,
  loadAnnouncements,
  loadCampuses,
  type Announcement,
} from "./data";
import { Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;
const k = c.announcements;
const TITLE_MAX = 80;
const BODY_MAX = 400;

export function AnnouncementsSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin" || staff.role === "safety_lead";
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [campuses, setCampuses] = useState<{ id: string; name: string }[]>([]);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [campusId, setCampusId] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sb = getSupabase();
    try {
      const [list, camps] = await Promise.all([loadAnnouncements(sb), loadCampuses(sb)]);
      setItems(list);
      setCampuses(camps);
      setCampusId((cur) => cur || camps[0]?.id || "");
    } catch {
      setError(c.loadFailed);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  async function create() {
    setOk(null);
    if (title.trim().length < 3 || title.length > TITLE_MAX) return setError(k.titleInvalid);
    if (body.trim().length < 3 || body.length > BODY_MAX) return setError(k.bodyInvalid);
    if (!campusId) return setError(k.campusMissing);
    setBusy(true);
    setError(null);
    try {
      await createAnnouncement(
        getSupabase(),
        { campusId, title, body, scheduledFor: sendAt ? new Date(sendAt).toISOString() : null },
        staff.user_id,
      );
      setTitle("");
      setBody("");
      setSendAt("");
      setOk(k.created);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setOk(null);
    setError(null);
    try {
      await deleteAnnouncement(getSupabase(), id);
      setOk(k.deleted);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!items) return error ? <Message error={error} /> : <p className="text-muted">Loading…</p>;

  return (
    <div className="flex flex-col gap-5">
      <Intro>{k.intro}</Intro>
      <p className="rounded-2xl bg-sunny-tint p-3 text-sm font-semibold text-ink-fixed">{k.deliveryNote}</p>
      {!canEdit && <Intro>{c.readOnly(c.who.adminsAndLeads)}</Intro>}
      <Message ok={ok} error={error} />

      {canEdit && (
        <section aria-labelledby="new-announcement" className="flex flex-col gap-3 rounded-2xl bg-sunk p-4">
          <h3 id="new-announcement" className="font-display text-lg font-semibold text-indigo dark:text-ink">
            {k.newTitle}
          </h3>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ann-title">{k.title}</Label>
            <Input id="ann-title" maxLength={TITLE_MAX} value={title} onChange={(e) => setTitle(e.target.value)} />
            <p className="text-xs text-muted">{k.count(title.length, TITLE_MAX)}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ann-body">{k.body}</Label>
            <Textarea id="ann-body" rows={4} maxLength={BODY_MAX} value={body} onChange={(e) => setBody(e.target.value)} />
            <p className="text-xs text-muted">{k.count(body.length, BODY_MAX)}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
            {campuses.length > 1 && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ann-campus">{k.campus}</Label>
                <Select id="ann-campus" value={campusId} onChange={(e) => setCampusId(e.target.value)}>
                  {campuses.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ann-when">{k.sendAt}</Label>
              <Input id="ann-when" type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} />
              <p className="text-xs text-muted">{k.sendAtHint}</p>
            </div>
          </div>
          <div>
            <Button disabled={busy} onClick={create}>
              {busy ? c.saving : k.create}
            </Button>
          </div>
        </section>
      )}

      <section aria-labelledby="ann-list" className="flex flex-col gap-3">
        <h3 id="ann-list" className="text-xs font-bold tracking-wide text-muted uppercase">
          {k.list}
        </h3>
        {items.length === 0 ? (
          <p className="text-sm text-muted">{k.empty}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((a) => (
              <Row key={a.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-bold">{a.title}</h4>
                  <Badge variant={a.sent_at ? "verified" : "pending"}>{a.sent_at ? k.sent : k.waiting}</Badge>
                </div>
                <p className="text-sm whitespace-pre-wrap">{a.body}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>{k.scheduledFor(formatWhen(a.scheduled_for))}</span>
                  {a.creator && <span>{k.by(a.creator.display_name)}</span>}
                  {canEdit && !a.sent_at && (
                    <Button size="sm" variant="destructive" className="ml-auto" onClick={() => remove(a.id)}>
                      {k.delete}
                    </Button>
                  )}
                </div>
              </Row>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">{k.deleteHint}</p>
      </section>
    </div>
  );
}
