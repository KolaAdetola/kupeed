import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** Needs migration 20261122000000_waitlist.sql. Admins only: the database checks the role inside each function. */

export interface WaitlistStats {
  confirmed: number;
  pending: number;
  unsubscribed: number;
  by_year: { year: string; confirmed: number; total: number }[];
  per_day: { day: string; signups: number }[];
  /** False while confirmation emails are paused (sign-ups are saved as pending). */
  emails_enabled?: boolean;
  /** Every campus, with how many chose it (and eligible app users). */
  by_school?: { campus_id: string; school: string; status: string; confirmed: number; total: number; app_users?: number }[];
  /** Schools typed into "Other", counted together. */
  other_schools?: { school: string; total: number }[];
}

export interface WaitlistExportRow {
  email: string;
  year_level: string;
  school?: string | null;
  confirmed_at: string;
}

async function call<T>(sb: Client, fn: string): Promise<T> {
  const { data, error } = await sb.rpc(fn);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

/** How many sign-ups (saved while emails were paused) have never been sent a confirmation. Admins only. */
export const adminWaitlistUnsent = async (sb: Client) => Number((await call<number | null>(sb, 'admin_waitlist_unsent')) ?? 0);

export interface SendPendingResult {
  sent: number;
  failed: number;
  remaining: number;
}

/**
 * Sends the confirmation email to the next 40 people who signed up while emails were paused. It goes through the `waitlist` Edge
 * Function (which holds the email key) with the admin's sign-in; the database checks they are an admin. Needs migration 20261126000001.
 * Throws `paused` when confirmation emails are switched off.
 */
export async function adminSendPendingConfirmations(sb: Client): Promise<SendPendingResult> {
  const { data, error } = await sb.functions.invoke('waitlist', { body: { action: 'send_pending' } });
  if (error) {
    let reason = 'failed';
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error === 'paused') reason = 'paused';
    } catch {
      // not JSON: a plain failure
    }
    throw new Error(reason);
  }
  if (!data?.ok) throw new Error('failed');
  return { sent: data.sent ?? 0, failed: data.failed ?? 0, remaining: data.remaining ?? 0 };
}

// ---- The people on the list (needs migration 20261126000003_waitlist_list.sql). Admins only; opening it is audited. ----

export interface WaitlistPerson {
  id: string;
  email: string;
  year_level: string;
  school: string | null;
  status: 'confirmed' | 'pending' | 'unsubscribed';
  created_at: string;
  confirmed_at: string | null;
}

export interface WaitlistFilters {
  status?: 'confirmed' | 'pending' | 'unsubscribed';
  campusId?: string;
  year?: string;
  search?: string;
}

export const WAITLIST_PAGE_SIZE = 50;

export async function adminWaitlistList(sb: Client, f: WaitlistFilters, offset = 0): Promise<{ total: number; rows: WaitlistPerson[] }> {
  const { data, error } = await sb.rpc('admin_waitlist_list', {
    p_status: f.status ?? null,
    p_campus: f.campusId ?? null,
    p_year: f.year ?? null,
    p_search: f.search?.trim() || null,
    p_offset: offset,
  });
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return { total: data?.total ?? 0, rows: data?.rows ?? [] };
}

// ---- Customised emails to waitlist & registered app users (needs migration 20261212000000_campaigns_app_users.sql) ----

export type CampaignAudienceSource = 'waitlist' | 'app' | 'all';

export interface CampaignAudience {
  /** Which pool(s) to include: waitlist only, app users only, or both (deduplicated). */
  source?: CampaignAudienceSource;
  /** One school (a campus id), or leave out for everyone. */
  campus_id?: string;
  /** Year levels, or leave out / empty for all. */
  year_levels?: string[];
}

export interface CampaignAudienceCount {
  total: number;
  app_users: number;
  waitlist_only: number;
}

export interface CampaignDraft {
  subject: string;
  body: string;
  buttonLabel: string;
  buttonUrl: string;
}

export interface CampaignSummary {
  id: string;
  subject: string;
  created_at: string;
  created_by_name: string;
  recipients_total: number;
  audience: CampaignAudience;
  app_users_count?: number;
  waitlist_only_count?: number;
  sent: number;
  queued: number;
  failed: number;
  skipped: number;
}

export const adminWaitlistAudienceCount = async (sb: Client, audience: CampaignAudience): Promise<CampaignAudienceCount> => {
  const { data, error } = await sb.rpc('admin_waitlist_audience_count', { p_audience: audience });
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  if (typeof data === 'number') {
    return { total: data, app_users: 0, waitlist_only: data };
  }
  return {
    total: Number(data?.total ?? 0),
    app_users: Number(data?.app_users ?? 0),
    waitlist_only: Number(data?.waitlist_only ?? 0),
  };
};

/** Takes a snapshot of who the email is for and returns the campaign id. Nothing is sent yet. */
export async function adminCreateCampaign(sb: Client, d: CampaignDraft, audience: CampaignAudience): Promise<string> {
  const { data, error } = await sb.rpc('admin_waitlist_campaign_create', {
    p_subject: d.subject,
    p_body: d.body,
    p_button_label: d.buttonLabel.trim() || null,
    p_button_url: d.buttonUrl.trim() || null,
    p_audience: audience,
  });
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as string;
}

export const adminCampaigns = async (sb: Client) => (await call<CampaignSummary[] | null>(sb, 'admin_waitlist_campaign_list')) ?? [];

export async function adminRetryCampaign(sb: Client, id: string): Promise<number> {
  const { data, error } = await sb.rpc('admin_waitlist_campaign_retry', { p_campaign: id });
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return Number(data ?? 0);
}

/** Sends the draft to the signed-in admin's own address with sample values. */
export async function adminSendCampaignTest(sb: Client, d: CampaignDraft, source: CampaignAudienceSource = 'waitlist'): Promise<void> {
  const { data, error } = await sb.functions.invoke('waitlist', {
    body: {
      action: 'campaign_test',
      subject: d.subject,
      body: d.body,
      buttonLabel: d.buttonLabel,
      buttonUrl: d.buttonUrl,
      source: source === 'app' ? 'app' : 'waitlist',
    },
  });
  if (error) {
    let detail = error.message;
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.detail) detail = String(body.detail);
      else if (body?.error) detail = String(body.error);
    } catch {
      // response may not be JSON
    }
    throw new Error(detail || 'failed');
  }
  if (!data?.ok) throw new Error(data?.detail ? String(data.detail) : 'failed');
}

export interface CampaignBatchResult {
  sent: number;
  failed: number;
  remaining: number;
  failed_total: number;
}

/** Sends the next 40 people of a campaign. Call again until `remaining` is 0. */
export async function adminSendCampaignBatch(sb: Client, campaignId: string): Promise<CampaignBatchResult> {
  const { data, error } = await sb.functions.invoke('waitlist', { body: { action: 'campaign_send', campaign_id: campaignId } });
  if (error || !data?.ok) throw new Error('failed');
  return data as CampaignBatchResult;
}

export const adminWaitlistStats = (sb: Client) => call<WaitlistStats>(sb, 'admin_waitlist_stats');

/** Every call is written to the audit log (who, and how many emails). */
export const adminWaitlistExport = async (sb: Client) => (await call<WaitlistExportRow[] | null>(sb, 'admin_waitlist_export')) ?? [];

/**
 * The launch email list as CSV. A value that starts with = + - @ (or a tab) is prefixed with an apostrophe, so a
 * spreadsheet can never run it as a formula (an address like "=cmd@x.com" is a valid email).
 */
export function waitlistCsv(rows: WaitlistExportRow[]): string {
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [
    'email,year_level,school,confirmed_at',
    ...rows.map((r) => [r.email, r.year_level, r.school ?? '', r.confirmed_at].map(cell).join(',')),
  ];
  return lines.join('\r\n') + '\r\n';
}
