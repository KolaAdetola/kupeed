import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** What a student can look at and undo in the Safety centre. Names only, never anything about the other person. */

export interface MyReport {
  ref: number;
  reason: string;
  status: 'open' | 'in_review' | 'resolved' | 'dismissed';
  submitted_at: string;
  closed_at: string | null;
}
export interface BlockedPerson {
  user_id: string;
  first_name: string | null;
  blocked_at: string;
}
export interface HiddenEntry {
  id: string;
  label: string;
  created_at: string;
}

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

export const getMyReports = async (sb: Client) => (await call<MyReport[] | null>(sb, 'get_my_reports')) ?? [];
export const getBlockedUsers = async (sb: Client) => (await call<BlockedPerson[] | null>(sb, 'get_blocked_users')) ?? [];
export const unblockUser = (sb: Client, userId: string) => call<void>(sb, 'unblock_user', { p_target: userId });
export const getMyHidden = async (sb: Client) => (await call<HiddenEntry[] | null>(sb, 'get_my_hidden')) ?? [];
export const unhide = (sb: Client, id: string) => call<void>(sb, 'unhide', { p_hidden_id: id });
export const hideByEmail = (sb: Client, email: string, label?: string) =>
  call<void>(sb, 'hide_by_email', { p_email: email, p_label: label ?? null });
