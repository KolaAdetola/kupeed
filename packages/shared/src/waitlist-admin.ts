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
  /** Every campus, with how many chose it. */
  by_school?: { campus_id: string; school: string; status: string; confirmed: number; total: number }[];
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
