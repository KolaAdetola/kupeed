import type { SupabaseClient } from "@supabase/supabase-js";
import { adminListReports, adminReportContext, type ReportStatus, type Severity } from "@campus/shared";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

export type ReportTab = "open" | "closed";

export type ReportRow = {
  id: string;
  ref: number;
  reporter_id: string | null;
  reported_id: string | null;
  source: "profile" | "chat";
  severity: Severity;
  status: ReportStatus;
  include_chat: boolean;
  also_block: boolean;
  assigned_to: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  resolution: string | null;
  created_at: string;
  /** Set when someone handed the report to the safety team. */
  escalated_at: string | null;
  /** The short name of the campus the report belongs to. */
  campus: string | null;
  category: { label: string; slug: string; page_on_call: boolean } | null;
  reporter: { first_name: string | null } | null;
  reported: { first_name: string | null } | null;
  assignee: { display_name: string } | null;
};

export type EvidenceMessage = {
  id: string;
  from: "reporter" | "reported";
  kind: "text" | "sticker" | "starter";
  body: string | null;
  sticker: string | null;
  reply_to?: string | null; // only on reports filed after replies existed
  at: string;
};

export type EvidenceProfile = {
  first_name?: string;
  age?: number;
  course?: string | null;
  year_level?: string | null;
  hall?: string | null;
  banner?: { kind: string; value: string } | null;
  photos?: { path: string; thumb: string | null }[];
  prompts?: { question: string; answer: string }[] | null;
};

export type AuditEntry = {
  id: number;
  actor_name: string | null;
  action: string;
  note: string;
  ends_at: string | null;
  created_at: string;
};

/** The locked part of a report. Only get_report_evidence() can open it, and every opening is written to the audit log. */
export type ReportEvidence = {
  details: string | null;
  messages: EvidenceMessage[];
  profile: EvidenceProfile | null;
};

export type ReportDetail = {
  attachments: string[];
  audit: AuditEntry[];
  priorActions: AuditEntry[];
  otherReports: number;
  account: { account_status: "active" | "suspended" | "banned"; suspended_until: string | null } | null;
};


function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

/**
 * The reports I may see, for the campus the screen is showing (null = all of mine). Most severe first, then oldest
 * first. One function for every staff role: it leaves out any report you are part of, and never returns the
 * encrypted text (that is get_report_evidence).
 */
export async function loadReports(sb: Client, tab: ReportTab, campusId: string | null): Promise<ReportRow[]> {
  return (await adminListReports(sb, tab, campusId)) as ReportRow[];
}

/** Opens the locked evidence. Writes a "Viewed evidence" line to the audit log, so call it once per opening. */
export async function loadReportEvidence(sb: Client, reportId: string): Promise<ReportEvidence> {
  const { data, error } = await sb.rpc("get_report_evidence", { p_report: reportId });
  fail(error);
  const e = (data ?? {}) as { details?: string | null; messages?: EvidenceMessage[]; reported_profile?: EvidenceProfile };
  const profile = e.reported_profile ?? null;
  return {
    details: e.details ?? null,
    messages: e.messages ?? [],
    profile: profile && Object.keys(profile).length > 0 ? profile : null,
  };
}

export async function loadReportDetail(sb: Client, r: ReportRow): Promise<ReportDetail> {
  const ctx = await adminReportContext(sb, r.id);
  return {
    attachments: ctx.attachments,
    audit: ctx.audit as AuditEntry[],
    priorActions: ctx.priorActions as AuditEntry[],
    otherReports: ctx.otherReports,
    account: ctx.account,
  };
}

export async function loadStaffList(sb: Client) {
  const { data, error } = await sb.from("staff").select("user_id, display_name").eq("is_active", true).order("display_name");
  fail(error);
  return (data ?? []) as { user_id: string; display_name: string }[];
}

export function hoursSince(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 36e5);
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}
