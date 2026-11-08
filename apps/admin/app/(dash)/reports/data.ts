import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReportStatus, Severity } from "@campus/shared";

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

const OPEN: ReportStatus[] = ["open", "in_review"];
const CLOSED: ReportStatus[] = ["resolved", "dismissed"];

const REPORT_COLUMNS = `
  id, ref, reporter_id, reported_id, source, severity, status, include_chat, also_block,
  assigned_to, first_response_at, resolved_at, resolution, created_at,
  category:report_categories(label, slug, page_on_call),
  reporter:profiles!reporter_id(first_name),
  reported:profiles!reported_id(first_name),
  assignee:staff!assigned_to(display_name)
`;

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

/** Staff can read reports directly (row-level security). Most severe first, then oldest first. */
export async function loadReports(sb: Client, tab: ReportTab): Promise<ReportRow[]> {
  const q = sb
    .from("reports")
    .select(REPORT_COLUMNS)
    .in("status", tab === "open" ? OPEN : CLOSED)
    .limit(200);
  const { data, error } =
    tab === "open"
      ? await q.order("severity", { ascending: false }).order("created_at", { ascending: true })
      : await q.order("resolved_at", { ascending: false, nullsFirst: false });
  fail(error);
  return (data ?? []) as unknown as ReportRow[];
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
  const reported = r.reported_id;
  const [attachments, audit, prior, others, account] = await Promise.all([
    sb.from("report_attachments").select("storage_path").eq("report_id", r.id),
    sb
      .from("moderation_actions")
      .select("id, actor_name, action, note, ends_at, created_at")
      .eq("report_id", r.id)
      .order("created_at", { ascending: true }),
    reported
      ? sb
          .from("moderation_actions")
          .select("id, actor_name, action, note, ends_at, created_at")
          .eq("target_user_id", reported)
          .neq("report_id", r.id)
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    reported
      ? sb.from("reports").select("id", { count: "exact", head: true }).eq("reported_id", reported).neq("id", r.id)
      : Promise.resolve({ count: 0, error: null }),
    reported
      ? sb.from("profiles").select("account_status, suspended_until").eq("id", reported).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const x of [attachments, audit, prior, others, account]) fail(x.error);

  return {
    attachments: ((attachments.data ?? []) as { storage_path: string }[]).map((a) => a.storage_path),
    audit: (audit.data ?? []) as AuditEntry[],
    priorActions: (prior.data ?? []) as AuditEntry[],
    otherReports: others.count ?? 0,
    account: (account.data ?? null) as ReportDetail["account"],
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
