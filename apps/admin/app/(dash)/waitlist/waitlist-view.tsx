"use client";

import { useEffect, useState } from "react";
import {
  adminCopy,
  adminSendPendingConfirmations,
  adminSetWaitlistEmails,
  adminWaitlistExport,
  adminWaitlistStats,
  adminWaitlistUnsent,
  waitlistCsv,
  type WaitlistStats,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Message } from "../settings/section-ui";
import { CampaignsPanel } from "./campaigns-panel";
import { PeoplePanel } from "./people-panel";

const c = adminCopy.waitlist;

/** The waitlist: how many are confirmed, who they are by year, sign-ups per day, and the launch list as a CSV. Admins only. */
export function WaitlistView() {
  const staff = useStaff();
  const [stats, setStats] = useState<WaitlistStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [emailNote, setEmailNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [unsent, setUnsent] = useState(0);
  const isAdmin = staff.role === "admin";

  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    adminWaitlistStats(getSupabase()).then(
      (s) => alive && setStats(s),
      () => alive && setFailed(true),
    );
    adminWaitlistUnsent(getSupabase()).then(
      (n) => alive && setUnsent(n),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [isAdmin, attempt]);

  async function toggleEmails(next: boolean) {
    setBusy(true);
    setEmailNote(null);
    try {
      await adminSetWaitlistEmails(getSupabase(), next);
      setEmailNote({ ok: true, text: c.emails.changed });
      setAttempt((n) => n + 1);
    } catch {
      setEmailNote({ ok: false, text: c.emails.failed });
    } finally {
      setBusy(false);
    }
  }

  async function sendPending() {
    setBusy(true);
    setEmailNote(null);
    try {
      const r = await adminSendPendingConfirmations(getSupabase());
      setEmailNote({ ok: true, text: c.emails.sent(r.sent, r.failed, r.remaining) });
      setAttempt((n) => n + 1);
    } catch (e) {
      setEmailNote({ ok: false, text: (e as Error).message === "paused" ? c.emails.sendPaused : c.emails.sendFailed });
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    setNote(null);
    try {
      const rows = await adminWaitlistExport(getSupabase());
      if (rows.length === 0) return setNote({ ok: false, text: c.export.none });
      const blob = new Blob(["﻿" + waitlistCsv(rows)], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kupeed-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNote({ ok: true, text: c.export.done(rows.length) });
    } catch {
      setNote({ ok: false, text: c.export.failed });
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <>
        <PageHeader title={c.title} />
        <p className="text-muted">{c.adminOnly}</p>
      </>
    );
  }

  const maxDay = Math.max(1, ...(stats?.per_day ?? []).map((d) => d.signups));
  const dayTotal = (stats?.per_day ?? []).reduce((a, d) => a + d.signups, 0);
  const maxYear = Math.max(1, ...(stats?.by_year ?? []).map((y) => y.total));

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />

      {failed ? (
        <div className="flex flex-col items-start gap-3">
          <Message error={c.loadFailed} />
          <Button onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{c.retry}</Button>
        </div>
      ) : !stats ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <div className="flex flex-col gap-5">
          <ul className="grid gap-4 sm:grid-cols-3">
            {[
              { label: c.confirmed, n: stats.confirmed, hint: c.confirmedHint },
              { label: c.pending, n: stats.pending, hint: stats.emails_enabled === false ? c.pendingHintPaused : c.pendingHint },
              { label: c.unsubscribed, n: stats.unsubscribed, hint: c.unsubscribedHint },
            ].map((t) => (
              <li key={t.label}>
                <Card>
                  <CardContent className="flex flex-col gap-1 pt-5">
                    <span className="text-sm font-semibold text-muted">{t.label}</span>
                    <span className="font-display text-4xl font-semibold text-indigo dark:text-ink">{t.n.toLocaleString("en-NG")}</span>
                    <span className="text-xs text-muted">{t.hint}</span>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>

          <PeoplePanel stats={stats} />

          <Card>
            <CardHeader>
              <CardTitle>{c.emails.title}</CardTitle>
              <p className="text-sm text-muted">{stats.emails_enabled === false ? c.emails.offBody : c.emails.onBody}</p>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div>
                <Button variant={stats.emails_enabled === false ? "default" : "outline"} disabled={busy} onClick={() => toggleEmails(stats.emails_enabled === false)}>
                  {stats.emails_enabled === false ? c.emails.turnOn : c.emails.turnOff}
                </Button>
              </div>
              {stats.emails_enabled !== false && unsent > 0 && (
                <div className="flex flex-col gap-2 border-t border-line pt-3">
                  <p className="text-sm font-semibold">{c.emails.sendTitle}</p>
                  <p className="text-sm text-muted">{c.emails.sendBody(unsent)}</p>
                  <div>
                    <Button disabled={busy} onClick={sendPending}>
                      {busy ? c.emails.sending : c.emails.sendButton(unsent)}
                    </Button>
                  </div>
                </div>
              )}
              {emailNote && (emailNote.ok ? <Message ok={emailNote.text} /> : <Message error={emailNote.text} />)}
            </CardContent>
          </Card>

          <CampaignsPanel stats={stats} />

          <Card>
            <CardHeader>
              <CardTitle>{c.bySchool.title}</CardTitle>
            </CardHeader>
            <CardContent>
              {(stats.by_school ?? []).every((s) => s.total === 0) && (stats.other_schools ?? []).length === 0 ? (
                <p className="text-sm text-muted">{c.bySchool.empty}</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {(stats.by_school ?? []).map((s) => (
                    <li key={s.campus_id} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-semibold">{s.school}</span>
                      <span className="text-muted">
                        {s.confirmed} {c.bySchool.confirmed} · {s.total} {c.bySchool.total}
                      </span>
                    </li>
                  ))}
                  {(stats.other_schools ?? []).length > 0 && (
                    <>
                      <li className="pt-2 text-xs font-bold tracking-wide text-muted uppercase">{c.bySchool.other}</li>
                      {(stats.other_schools ?? []).map((s) => (
                        <li key={s.school} className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="font-semibold capitalize">{s.school}</span>
                          <span className="text-muted">{s.total} {c.bySchool.total}</span>
                        </li>
                      ))}
                    </>
                  )}
                </ul>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{c.byYear.title}</CardTitle>
              </CardHeader>
              <CardContent>
                {stats.by_year.every((y) => y.total === 0) ? (
                  <p className="text-sm text-muted">{c.byYear.empty}</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {stats.by_year.map((y) => (
                      <li key={y.year} className="flex flex-col gap-1.5">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="font-semibold">{y.year}</span>
                          <span className="text-muted">
                            {y.confirmed} {c.byYear.confirmed} · {y.total} {c.byYear.total}
                          </span>
                        </div>
                        {/* One colour, length is the number: the lighter bar is everyone who signed up, the darker one the confirmed. */}
                        <div className="relative h-2.5 w-full rounded-full bg-sunk" aria-hidden>
                          <div className="absolute inset-y-0 left-0 rounded-full bg-lilac" style={{ width: `${(y.total / maxYear) * 100}%` }} />
                          <div className="absolute inset-y-0 left-0 rounded-full bg-indigo" style={{ width: `${(y.confirmed / maxYear) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{c.perDay.title}</CardTitle>
                <p className="text-sm text-muted">{dayTotal > 0 ? c.perDay.total(dayTotal) : c.perDay.sub}</p>
              </CardHeader>
              <CardContent>
                {dayTotal === 0 ? (
                  <p className="text-sm text-muted">{c.perDay.empty}</p>
                ) : (
                  <>
                    <div className="flex h-32 items-end gap-[3px]" aria-hidden>
                      {stats.per_day.map((d) => (
                        <div key={d.day} title={`${d.day}: ${d.signups}`} className="flex-1 rounded-t bg-indigo" style={{ height: `${Math.max(d.signups ? 4 : 0, (d.signups / maxDay) * 100)}%` }} />
                      ))}
                    </div>
                    <table className="sr-only">
                      <caption>{c.perDay.title}</caption>
                      <tbody>
                        {stats.per_day.map((d) => (
                          <tr key={d.day}>
                            <th scope="row">{d.day}</th>
                            <td>{d.signups}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{c.export.title}</CardTitle>
              <p className="text-sm text-muted">{c.export.body}</p>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={busy || stats.confirmed === 0} onClick={download}>
                  {busy ? c.export.working : c.export.button(stats.confirmed)}
                </Button>
                <span className="text-xs text-muted">{c.export.note}</span>
              </div>
              {note && (note.ok ? <Message ok={note.text} /> : <Message error={note.text} />)}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
