"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adminCampaigns,
  adminCopy,
  adminCreateCampaign,
  adminRetryCampaign,
  adminSendCampaignBatch,
  adminSendCampaignTest,
  adminWaitlistAudienceCount,
  type CampaignAudience,
  type CampaignAudienceCount,
  type CampaignAudienceSource,
  type CampaignSummary,
  type WaitlistStats,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Checkbox, Message } from "../settings/section-ui";

const c = adminCopy.waitlist.campaigns;
const YEARS = ["100L", "200L", "300L", "400L", "500L", "PG"];
const SOURCES: CampaignAudienceSource[] = ["waitlist", "app", "all"];

type Note = { ok: boolean; text: string } | null;

/** Write a customised email, pick who it is for (source, school, year), test it on yourself, then send it in batches. Admins only. */
export function CampaignsPanel({ stats }: { stats: WaitlistStats }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [source, setSource] = useState<CampaignAudienceSource>("waitlist");
  const [campusId, setCampusId] = useState("");
  const [years, setYears] = useState<string[]>([]);
  const [count, setCount] = useState<CampaignAudienceCount | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"test" | "send" | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [list, setList] = useState<CampaignSummary[]>([]);

  const audience: CampaignAudience = {
    source,
    ...(campusId ? { campus_id: campusId } : {}),
    ...(years.length > 0 ? { year_levels: years } : {}),
  };
  const audienceKey = JSON.stringify(audience);

  const loadList = useCallback(() => {
    adminCampaigns(getSupabase()).then(setList, () => {});
  }, []);
  useEffect(loadList, [loadList]);

  // How many people the current audience means (recounted shortly after any change).
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      adminWaitlistAudienceCount(getSupabase(), JSON.parse(audienceKey) as CampaignAudience).then(
        (n) => alive && setCount(n),
        () => alive && setCount(null),
      );
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [audienceKey]);

  const draft = { subject, body, buttonLabel: label, buttonUrl: url };
  const ready = subject.trim().length >= 3 && body.trim().length >= 10 && (label.trim() === "") === (url.trim() === "");

  function touch() {
    setConfirming(false);
    setNote(null);
  }

  async function test() {
    setBusy("test");
    setNote(null);
    try {
      await adminSendCampaignTest(getSupabase(), draft, source);
      setNote({ ok: true, text: c.testDone });
    } catch (e) {
      const detail = e instanceof Error && e.message && e.message !== "failed" ? e.message : "";
      setNote({ ok: false, text: detail ? `${c.testFailed} (${detail})` : c.testFailed });
    } finally {
      setBusy(null);
    }
  }

  /** Sends batches until the campaign has nobody left. Safe to call again after a failure: nobody is mailed twice. */
  async function run(campaignId: string, total: number, already = 0) {
    let done = already;
    let failedTotal = 0;
    let sentTotal = 0;
    setProgress({ done, total });
    for (;;) {
      const r = await adminSendCampaignBatch(getSupabase(), campaignId);
      done += r.sent + r.failed;
      sentTotal += r.sent;
      failedTotal = r.failed_total;
      setProgress({ done, total });
      if (r.remaining === 0) break;
    }
    setNote({ ok: true, text: c.done(sentTotal, failedTotal) });
  }

  async function send() {
    setBusy("send");
    setConfirming(false);
    setNote(null);
    let id: string | null = null;
    try {
      id = await adminCreateCampaign(getSupabase(), draft, audience);
      await run(id, count?.total ?? 0);
      setSubject("");
      setBody("");
      setLabel("");
      setUrl("");
    } catch (e) {
      const hint = (e as { hint?: string }).hint;
      if (!id) {
        setNote({ ok: false, text: hint === "invalid_input" ? c.invalid : hint === "no_recipients" ? c.noRecipients : c.failed });
      } else {
        setNote({ ok: false, text: c.stopped });
      }
    } finally {
      setBusy(null);
      setProgress(null);
      loadList();
    }
  }

  async function resume(item: CampaignSummary, retry: boolean) {
    setBusy("send");
    setNote(null);
    try {
      if (retry) await adminRetryCampaign(getSupabase(), item.id);
      await run(item.id, item.recipients_total, item.sent + item.failed + item.skipped - (retry ? item.failed : 0));
    } catch {
      setNote({ ok: false, text: c.stopped });
    } finally {
      setBusy(null);
      setProgress(null);
      loadList();
    }
  }

  const schools = (stats.by_school ?? []).filter((s) => {
    if (source === "waitlist") return s.confirmed > 0;
    if (source === "app") return (s.app_users ?? 0) > 0;
    return s.confirmed > 0 || (s.app_users ?? 0) > 0;
  });
  const n = count?.total ?? 0;

  function changeSource(next: CampaignAudienceSource) {
    setSource(next);
    const stillValid =
      campusId !== "" &&
      (stats.by_school ?? []).some((s) => {
        if (s.campus_id !== campusId) return false;
        if (next === "waitlist") return s.confirmed > 0;
        if (next === "app") return (s.app_users ?? 0) > 0;
        return s.confirmed > 0 || (s.app_users ?? 0) > 0;
      });
    if (!stillValid) setCampusId("");
    touch();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{c.title}</CardTitle>
        <p className="text-sm text-muted">{c.body}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cp-subject">{c.subject}</Label>
          <Input id="cp-subject" maxLength={120} value={subject} onChange={(e) => { setSubject(e.target.value); touch(); }} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cp-body">{c.message}</Label>
          <Textarea id="cp-body" rows={8} maxLength={5000} value={body} onChange={(e) => { setBody(e.target.value); touch(); }} />
          <p className="text-xs text-muted">{c.messageHint}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cp-label">{c.buttonLabel}</Label>
            <Input id="cp-label" maxLength={40} value={label} onChange={(e) => { setLabel(e.target.value); touch(); }} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cp-url">{c.buttonUrl}</Label>
            <Input id="cp-url" type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => { setUrl(e.target.value); touch(); }} />
            <p className="text-xs text-muted">{c.buttonUrlHint}</p>
          </div>
        </div>

        <fieldset className="flex flex-col gap-3 rounded-2xl bg-sunk p-4">
          <legend className="px-1 text-sm font-bold">{c.audience}</legend>
          <div role="radiogroup" aria-label={c.sourceLabel} className="flex flex-wrap gap-x-5 gap-y-2">
            {SOURCES.map((s) => (
              <label key={s} className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="radio"
                  name="cp-source"
                  className="size-4"
                  checked={source === s}
                  onChange={() => changeSource(s)}
                />
                {c.sources[s]}
              </label>
            ))}
          </div>
          <Select aria-label={c.audience} value={campusId} onChange={(e) => { setCampusId(e.target.value); touch(); }}>
            <option value="">{c.everyone}</option>
            {schools.map((s) => (
              <option key={s.campus_id} value={s.campus_id}>
                {s.school} ({c.schoolCounts(s.confirmed, s.app_users ?? 0, source)})
              </option>
            ))}
          </Select>
          <div role="group" aria-label={c.years} className="flex flex-wrap gap-x-5 gap-y-2">
            {YEARS.map((y) => (
              <Checkbox
                key={y}
                checked={years.includes(y)}
                onChange={(on) => {
                  setYears((cur) => (on ? [...cur, y] : cur.filter((v) => v !== y)));
                  touch();
                }}
              >
                {y}
              </Checkbox>
            ))}
          </div>
          <p className="text-xs text-muted">{c.years}</p>
          <p className="text-sm font-semibold" aria-live="polite">
            {count === null
              ? ""
              : count.total === 0
                ? c.countNone
                : source === "all"
                  ? c.countBreakdown(count.total, count.app_users, count.waitlist_only)
                  : c.count(count.total)}
          </p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={!ready || busy !== null} onClick={test}>
            {busy === "test" ? c.testing : c.test}
          </Button>
          {!confirming ? (
            <Button disabled={!ready || n === 0 || busy !== null} onClick={() => setConfirming(true)}>
              {busy === "send" && progress ? c.sending(progress.done, progress.total) : c.send(n)}
            </Button>
          ) : (
            <>
              <Button disabled={busy !== null} onClick={send}>{c.confirm(n)}</Button>
              <Button variant="outline" onClick={() => setConfirming(false)}>{c.cancel}</Button>
            </>
          )}
        </div>
        {confirming && <p className="text-sm text-muted">{c.confirmNote}</p>}
        {busy === "send" && progress && (
          <p role="status" className="text-sm font-semibold">{c.sending(progress.done, progress.total)}</p>
        )}
        {note && (note.ok ? <Message ok={note.text} /> : <Message error={note.text} />)}

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <p className="text-sm font-semibold">{c.sentTitle}</p>
          {list.length === 0 ? (
            <p className="text-sm text-muted">{c.sentEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {list.map((item) => (
                <li key={item.id} className="flex flex-col gap-1 rounded-2xl bg-sunk p-3 text-sm">
                  <span className="font-semibold">{item.subject}</span>
                  <span className="text-muted">
                    {new Date(item.created_at).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })} · {c.by(item.created_by_name)} ·{" "}
                    {c.sources[item.audience?.source ?? "waitlist"]} ·{" "}
                    {c.sentLine(item.sent, item.recipients_total)}
                    {item.queued > 0 && ` · ${c.queued(item.queued)}`}
                    {item.failed > 0 && ` · ${c.failedCount(item.failed)}`}
                    {item.skipped > 0 && ` · ${c.skipped(item.skipped)}`}
                  </span>
                  {(item.queued > 0 || item.failed > 0) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {item.queued > 0 && (
                        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => resume(item, false)}>
                          {c.continue}
                        </Button>
                      )}
                      {item.failed > 0 && (
                        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => resume(item, true)}>
                          {c.retry}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
