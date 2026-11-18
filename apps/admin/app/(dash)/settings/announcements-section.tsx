"use client";

import { useCallback, useEffect, useState } from "react";
import { adminCopy, announcementLinkProblem } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  bannerLive,
  createAnnouncement,
  deleteAnnouncement,
  formatWhen,
  loadAnnouncements,
  loadCampuses,
  takeDownBanner,
  type Announcement,
} from "./data";
import { Intro, Message, Row } from "./section-ui";

const c = adminCopy.settings;
const k = c.announcements;
const TITLE_MAX = 80;
const BODY_MAX = 400;
const LABEL_MAX = 30;

function Tick({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex min-h-11 items-start gap-3">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4 shrink-0 accent-coral" />
      <span className="flex flex-col">
        <span className="text-sm font-bold">{label}</span>
        <span className="text-xs text-muted">{hint}</span>
      </span>
    </label>
  );
}

export function AnnouncementsSection() {
  const staff = useStaff();
  const canEdit = staff.role === "admin" || staff.role === "safety_lead";
  const [items, setItems] = useState<Announcement[] | null>(null);
  /** When the list was loaded: what "live" is measured against (render stays pure). */
  const [now, setNow] = useState(0);
  const [campuses, setCampuses] = useState<{ id: string; name: string }[]>([]);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [campusId, setCampusId] = useState("");
  const [sendAt, setSendAt] = useState("");
  const [showBanner, setShowBanner] = useState(true);
  const [toTeamChat, setToTeamChat] = useState(true);
  const [sendPush, setSendPush] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sb = getSupabase();
    try {
      const [list, camps] = await Promise.all([loadAnnouncements(sb), loadCampuses(sb)]);
      setItems(list);
      setNow(Date.now());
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
    if (!showBanner && !toTeamChat) return setError(k.somewhere);
    if (announcementLinkProblem(linkUrl)) return setError(k.linkInvalid);
    if (linkUrl.trim() && (!linkLabel.trim() || linkLabel.trim().length > LABEL_MAX)) return setError(k.linkLabelMissing);
    setBusy(true);
    setError(null);
    try {
      await createAnnouncement(
        getSupabase(),
        {
          campusId,
          title,
          body,
          scheduledFor: sendAt ? new Date(sendAt).toISOString() : null,
          showBanner,
          toTeamChat,
          sendPush,
          linkUrl: linkUrl.trim() || null,
          linkLabel: linkLabel.trim() || null,
        },
        staff.user_id,
      );
      setTitle("");
      setBody("");
      setSendAt("");
      setLinkUrl("");
      setLinkLabel("");
      setOk(k.created);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function takeDown(id: string) {
    setOk(null);
    setError(null);
    try {
      await takeDownBanner(getSupabase(), id);
      setOk(k.takenDown);
      await load();
    } catch (e) {
      setError((e as Error).message);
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
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-bold">{k.where}</legend>
            <Tick id="ann-banner" label={k.showBanner} hint={k.showBannerHint} checked={showBanner} onChange={setShowBanner} />
            <Tick id="ann-chat" label={k.toTeamChat} hint={k.toTeamChatHint} checked={toTeamChat} onChange={setToTeamChat} />
            <Tick id="ann-push" label={k.sendPush} hint={k.sendPushHint} checked={sendPush} onChange={setSendPush} />
          </fieldset>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ann-link">{k.link}</Label>
              <Input id="ann-link" inputMode="url" maxLength={500} placeholder="/campus" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
              <p className="text-xs text-muted">{k.linkHint}</p>
            </div>
            {linkUrl.trim() && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ann-link-label">{k.linkLabel}</Label>
                <Input id="ann-link-label" maxLength={LABEL_MAX} value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} />
                <p className="text-xs text-muted">{k.count(linkLabel.length, LABEL_MAX)}</p>
              </div>
            )}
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
            {items.map((a) => {
              const live = new Date(a.scheduled_for).getTime() <= now;
              const banner = bannerLive(a, now);
              return (
                <Row key={a.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold">{a.title}</h4>
                    <Badge variant={live ? "verified" : "pending"}>{live ? k.live : k.scheduled}</Badge>
                    {a.show_banner && <Badge variant="outline">{banner || !live ? k.bannerBadge : k.bannerOver}</Badge>}
                    {a.to_team_chat && <Badge variant="outline">{k.chatBadge}</Badge>}
                    <Badge variant="outline">{!a.send_push ? k.noPush : a.sent_at ? k.pushSent : k.pushWaiting}</Badge>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{a.body}</p>
                  {a.link_url && (
                    <p className="text-xs text-muted">
                      {a.link_label} → {a.link_url}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span>{k.scheduledFor(formatWhen(a.scheduled_for))}</span>
                    {a.creator && <span>{k.by(a.creator.display_name)}</span>}
                    {canEdit && banner && (
                      <Button size="sm" variant="outline" className="ml-auto" onClick={() => takeDown(a.id)}>
                        {k.takeDown}
                      </Button>
                    )}
                    {canEdit && !live && (
                      <Button size="sm" variant="destructive" className="ml-auto" onClick={() => remove(a.id)}>
                        {k.delete}
                      </Button>
                    )}
                  </div>
                </Row>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-muted">{k.deleteHint}</p>
      </section>
    </div>
  );
}
