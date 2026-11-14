import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/**
 * Multi-campus helpers: a student's campus, invite codes, and the staff-side functions for campuses, invite codes,
 * ambassador applications and the waitlist. Every one of these is checked in the database (who you are, which
 * campuses you cover); nothing here is a security boundary.
 */

async function call<T>(sb: Client, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

// ---- Campus status ----------------------------------------------------------------------------------------------

export type CampusStatus = 'requested' | 'setting_up' | 'prelaunch' | 'live' | 'paused';
export const CAMPUS_STATUSES: CampusStatus[] = ['requested', 'setting_up', 'prelaunch', 'live', 'paused'];

/** The campus the student's gate cares about: live, prelaunch (invite-only, hidden), paused, or not set up. */
export type CampusState = CampusStatus | 'none';

export interface MyCampus {
  id: string;
  name: string;
  short_name: string;
  city: string | null;
  status: CampusStatus;
  security_phone: string | null;
  timezone: string;
}

/** The student's own campus: its names (for "Nile" in the copy), its status and its security number. */
export const getMyCampus = (sb: Client) => call<MyCampus | null>(sb, 'get_my_campus');

/** Before an account exists: is this school's email address open? */
export const checkSignupEmail = (sb: Client, email: string) =>
  call<{ status: 'open' | 'waitlist'; short_name?: string; /** Is the domain one of our schools'? */ matched?: boolean }>(sb, 'check_signup_email', { p_email: email });

// ---- Invite codes (student side) ----------------------------------------------------------------------------------

export interface RedeemResult {
  ok: boolean;
  error?: 'invite_invalid';
  already?: boolean;
  campus?: { short_name: string; status: CampusStatus };
}

/** A student redeems a campus representative's invite code. A wrong code always gets the same calm answer. */
export const redeemInviteCode = (sb: Client, code: string) => call<RedeemResult>(sb, 'redeem_invite_code', { p_code: code });

/** What students may type: letters and digits, with or without dashes. Shown as XXXX-XXXX-XX. */
export function cleanInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}
export function formatInviteCode(raw: string): string {
  const c = cleanInviteCode(raw);
  return [c.slice(0, 4), c.slice(4, 8), c.slice(8, 10)].filter(Boolean).join('-');
}
export const INVITE_CODE_LENGTH = 10;

// ---- Staff: campuses ----------------------------------------------------------------------------------------------

export interface CampusTheme {
  primary?: string;
  accent?: string;
  logo_url?: string;
}
export interface CampusSettings {
  allowed_year_levels?: string[];
  verification_sla_hours?: number;
  daily_suggestions?: number;
  invite_quota?: number;
}
export interface AdminCampus {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  city: string | null;
  status: CampusStatus;
  email_domains: string[];
  timezone: string;
  security_phone: string | null;
  settings: CampusSettings;
  theme: CampusTheme;
  students: number;
  halls: number;
  courses: number;
}

/** The campuses I can see: all of them for an admin, mine for everyone else. */
export const adminListCampuses = (sb: Client) => call<AdminCampus[]>(sb, 'admin_list_campuses');
export const adminCreateCampus = (sb: Client, data: Partial<Omit<AdminCampus, 'id' | 'students' | 'halls' | 'courses'>>) =>
  call<string>(sb, 'admin_create_campus', { p_data: data });
/** Admins change anything; a campus representative only name, short name, city, security phone and theme. */
export const adminUpdateCampus = (sb: Client, campusId: string, data: Record<string, unknown>) =>
  call<void>(sb, 'admin_update_campus', { p_campus: campusId, p_data: data });
export const adminSetStaffCampuses = (sb: Client, staffId: string, campusIds: string[]) =>
  call<void>(sb, 'admin_set_staff_campuses', { p_staff: staffId, p_campuses: campusIds });
export const adminSeedCampusQuestions = (sb: Client, campusId: string, count = 45) =>
  call<number>(sb, 'admin_seed_campus_questions', { p_campus: campusId, p_count: count });

// ---- Staff: invite codes ------------------------------------------------------------------------------------------

export interface InviteCodeRow {
  id: string;
  hint: string;
  label: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  status: 'active' | 'used' | 'expired' | 'revoked';
  used_by_name: string | null;
  created_by_name: string | null;
}

/** Makes codes and returns them once: the database keeps only a keyed hash, so they can't be shown again. */
export const createInviteCodes = (sb: Client, campusId: string, count: number, label?: string) =>
  call<{ codes: string[] }>(sb, 'create_invite_codes', { p_campus: campusId, p_count: count, p_label: label ?? null });
export const listInviteCodes = (sb: Client, campusId: string) =>
  call<{ quota: number; codes: InviteCodeRow[] }>(sb, 'list_invite_codes', { p_campus: campusId });
export const revokeInviteCode = (sb: Client, codeId: string) => call<void>(sb, 'revoke_invite_code', { p_code: codeId });

// ---- Staff: ambassador applications -------------------------------------------------------------------------------

export interface CampusApplication {
  id: string;
  created_at: string;
  status: 'new' | 'approved' | 'rejected';
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  school_name: string;
  short_name: string;
  city: string | null;
  email_domains: string[];
  halls: string[];
  courses: string[];
  security_phone: string | null;
  theme: CampusTheme;
  spot_ideas: string | null;
  notes: string | null;
  campus_id: string | null;
}
export const adminListApplications = (sb: Client) => call<CampusApplication[]>(sb, 'admin_list_applications');
export const adminCreateCampusFromApplication = (sb: Client, id: string) =>
  call<string>(sb, 'admin_create_campus_from_application', { p_application: id });
export const adminRejectApplication = (sb: Client, id: string) => call<void>(sb, 'admin_reject_application', { p_application: id });

// ---- Staff: reports (one list for every role) -----------------------------------------------------------------------

export const adminListReports = (sb: Client, tab: 'open' | 'closed', campusId: string | null) =>
  call<unknown[]>(sb, 'admin_list_reports', { p_tab: tab, p_campus: campusId });
export const adminReportContext = (sb: Client, reportId: string) =>
  call<{
    attachments: string[];
    audit: { id: number; actor_name: string | null; action: string; note: string; ends_at: string | null; created_at: string }[];
    priorActions: { id: number; actor_name: string | null; action: string; note: string; ends_at: string | null; created_at: string }[];
    otherReports: number;
    account: { account_status: 'active' | 'suspended' | 'banned'; suspended_until: string | null } | null;
    escalated_at: string | null;
  }>(sb, 'admin_report_context', { p_report: reportId });
/** Hands a report to the safety team. Open to every staff role that can see the report. */
export const escalateReport = (sb: Client, reportId: string, note: string) =>
  call<void>(sb, 'escalate_report', { p_report: reportId, p_note: note });

// ---- Staff: waitlist --------------------------------------------------------------------------------------------------

export const adminSetWaitlistEmails = (sb: Client, enabled: boolean) =>
  call<void>(sb, 'admin_set_waitlist_emails', { p_enabled: enabled });
