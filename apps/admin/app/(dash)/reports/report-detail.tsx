"use client";

import { useEffect, useState } from "react";
import { adminCopy, assignReport, type ReportStatus, type Severity } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { useStaff } from "@/components/staff-gate";
import { DecidePanel } from "./decide-panel";
import { ChatEvidence, ProfileSnapshot, Screenshots } from "./evidence";
import { formatDate, loadReportDetail, loadReportEvidence, loadStaffList, type AuditEntry, type ReportDetail, type ReportEvidence, type ReportRow } from "./data";

const c = adminCopy.reports;
const d = c.detail;

export const SEVERITY_VARIANT: Record<Severity, "high" | "medium" | "low"> = { high: "high", medium: "medium", low: "low" };
export const STATUS_VARIANT: Record<ReportStatus, "pending" | "default" | "verified" | "outline"> = {
  open: "pending",
  in_review: "default",
  resolved: "verified",
  dismissed: "outline",
};

function Audit({ entries, empty }: { entries: AuditEntry[]; empty: string }) {
  if (entries.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {entries.map((a) => (
        <li key={a.id} className="rounded-xl bg-sunk p-3 text-sm">
          <p className="font-bold capitalize">
            {a.action.replaceAll("_", " ")}
            <span className="font-normal text-muted">
              {" "}
              · {a.actor_name ?? "Staff"} · {formatDate(a.created_at)}
            </span>
          </p>
          <p>{a.note}</p>
        </li>
      ))}
    </ul>
  );
}

export function ReportDetailPanel({ report, onChanged }: { report: ReportRow; onChanged: (message?: string) => void }) {
  const staff = useStaff();
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [evidence, setEvidence] = useState<ReportEvidence | null>(null);
  const [team, setTeam] = useState<{ user_id: string; display_name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Opening a report opens its locked evidence once, and that is written to the audit log. Keyed on the id, so
  // a refresh of the queue (after an assignment, say) doesn't count as opening it again.
  const canOpenEvidence = staff.role !== "verifier";
  useEffect(() => {
    if (!canOpenEvidence) return;
    let alive = true;
    setEvidence(null); // eslint-disable-line react-hooks/set-state-in-effect -- a new report starts empty
    loadReportEvidence(getSupabase(), report.id).then(
      (e) => alive && setEvidence(e),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [report.id, canOpenEvidence]);

  // The rest is reloaded when the report changes, and again once the evidence is open so the audit trail shows it.
  useEffect(() => {
    const sb = getSupabase();
    loadReportDetail(sb, report).then(setDetail).catch((e: Error) => setError(e.message));
    loadStaffList(sb).then(setTeam).catch(() => setTeam([]));
  }, [report, evidence]);

  const closed = report.status === "resolved" || report.status === "dismissed";

  async function assign(staffId?: string) {
    setBusy(true);
    setError(null);
    try {
      await assignReport(getSupabase(), report.id, staffId);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="min-w-0 flex-[2_1_520px]">
      <CardContent className="flex flex-col gap-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-2xl font-semibold text-indigo dark:text-ink">Report #R-{report.ref}</h2>
            <p className="text-sm text-muted">
              {report.category?.label ?? "—"} · {c.source[report.source]} · {formatDate(report.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={SEVERITY_VARIANT[report.severity]}>{c.severity[report.severity]}</Badge>
            <Badge variant={STATUS_VARIANT[report.status]}>{c.status[report.status]}</Badge>
            {report.escalated_at && <Badge variant="verified">{adminCopy.escalate.badge}</Badge>}
            {report.campus && <span className="text-xs font-semibold text-muted">{report.campus}</span>}
          </div>
        </header>

        {error && (
          <p role="alert" className="rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">
            {error}
          </p>
        )}

        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-4 text-sm">
          <div>
            <dt className="text-muted">{d.reporter}</dt>
            <dd className="font-bold">{report.reporter?.first_name ?? c.deletedUser}</dd>
          </div>
          <div>
            <dt className="text-muted">{d.reported}</dt>
            <dd className="font-bold">{report.reported?.first_name ?? c.deletedUser}</dd>
            {detail?.account && (
              <dd className="mt-1">
                <Badge variant={detail.account.account_status === "active" ? "verified" : detail.account.account_status === "banned" ? "banned" : "suspended"}>
                  {d.accountStatus[detail.account.account_status]}
                </Badge>
              </dd>
            )}
            {detail && <dd className="mt-1 text-muted">{d.otherReports(detail.otherReports)}</dd>}
          </div>
          <div>
            <dt className="text-muted">{d.assignedTo}</dt>
            <dd className="font-bold">{report.assignee?.display_name ?? d.unassigned}</dd>
          </div>
        </dl>

        {!closed && (
          <div className="flex flex-wrap items-center gap-2">
            {report.assigned_to !== staff.user_id && (
              <Button variant="outline" disabled={busy} onClick={() => assign()}>
                {d.assignToMe}
              </Button>
            )}
            {team.length > 1 && (
              <Select
                aria-label={d.assignTo}
                className="w-auto min-w-48"
                value=""
                disabled={busy}
                onChange={(e) => e.target.value && assign(e.target.value)}
              >
                <option value="">{d.assignTo}</option>
                {team.map((t) => (
                  <option key={t.user_id} value={t.user_id}>
                    {t.display_name}
                  </option>
                ))}
              </Select>
            )}
          </div>
        )}

        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-bold tracking-wide text-muted uppercase">{d.details}</h3>
          <p className="whitespace-pre-wrap">{!canOpenEvidence ? <span className="text-muted">{d.evidenceRoles}</span> : evidence ? (evidence.details ?? <span className="text-muted">{d.noDetails}</span>) : <span className="text-muted">{d.openingEvidence}</span>}</p>
          {report.also_block && <p className="text-sm text-muted">{d.alsoBlocked}</p>}
        </section>

        <section className="flex flex-col gap-3">
          <div>
            <h3 className="text-xs font-bold tracking-wide text-muted uppercase">{d.evidence}</h3>
            <p className="text-sm text-muted">{d.evidenceNote}</p>
          </div>
          {!canOpenEvidence ? (
            <p className="text-sm text-muted">{d.evidenceRoles}</p>
          ) : detail && evidence ? (
            <>
              <ChatEvidence report={report} messages={evidence.messages} />
              {evidence.profile && <ProfileSnapshot profile={evidence.profile} />}
              <Screenshots paths={detail.attachments} />
            </>
          ) : (
            !error && <p className="text-sm text-muted">Loading…</p>
          )}
        </section>

        {detail && (
          <>
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-bold tracking-wide text-muted uppercase">{d.priorActions}</h3>
              <Audit entries={detail.priorActions} empty={d.noPriorActions} />
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-bold tracking-wide text-muted uppercase">{d.auditTrail}</h3>
              <Audit entries={detail.audit} empty={d.noAudit} />
            </section>
          </>
        )}

        {closed ? (
          <p className="rounded-2xl bg-sunk p-4 text-sm font-semibold">
            {d.resolution}: <span className="capitalize">{report.resolution ?? report.status}</span>
            {report.resolved_at && <span className="font-normal text-muted"> · {d.closedOn(formatDate(report.resolved_at))}</span>}
          </p>
        ) : (
          <DecidePanel report={report} onDone={(message) => onChanged(message)} />
        )}
      </CardContent>
    </Card>
  );
}
