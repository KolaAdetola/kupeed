import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** Needs migrations 20261127000000_handles.sql and 20261127000001_connection_requests.sql. */

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
export const HANDLE_CHANGE_DAYS = 30;

export type HandleProblem = 'too_short' | 'too_long' | 'characters' | 'dots';

/** The rules the database enforces, mirrored only to give calm messages while typing. The database has the last word. */
export function normalizeHandle(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase();
}

export function handleProblem(handle: string): HandleProblem | null {
  if (handle.length < HANDLE_MIN) return 'too_short';
  if (handle.length > HANDLE_MAX) return 'too_long';
  if (!/^[a-z0-9_.]+$/.test(handle)) return 'characters';
  if (handle.startsWith('.') || handle.endsWith('.') || handle.includes('..')) return 'dots';
  return null;
}

/** A few ideas based on the first name. Only a starting point; every one still goes through the availability check. */
export function suggestHandles(firstName: string): string[] {
  const base = firstName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12);
  if (base.length < 2) return [];
  const pad = (s: string) => (s.length < HANDLE_MIN ? `${s}_` : s);
  return [pad(base), `${base}_ng`, `${base}.campus`, `${base}_${new Date().getFullYear() % 100}`].map(pad);
}

export type HandleAvailability = { available: boolean; reason: HandleProblem | 'unavailable' | null };

export interface HandleCard {
  user_id: string;
  handle: string;
  first_name: string;
  course: string | null;
  year_level: string | null;
  photo: { path: string; thumb: string | null } | null;
  match_id: string | null;
  /** 'sent' also covers a request that was declined: the sender never learns the difference. */
  request: 'sent' | 'incoming' | null;
  /** Something about YOU that makes Connect fail (known in advance, so the button can say why instead of failing). */
  connect_blocked: ConnectBlocked | null;
}

/** What stops this student connecting: paused, in Couples mode, a short break after leaving it, or the account itself. */
export type ConnectBlocked = 'paused' | 'in_couple' | 'couple_pause' | 'not_active';

/** The reasons send_connection_request refuses, as hints on the error. Nothing about the other person is ever one of them. */
export const CONNECT_ERROR_HINTS = ['paused', 'in_couple', 'couple_pause', 'not_active', 'not_eligible', 'rate_limited', 'too_many_pending', 'match_cap'] as const;
export type ConnectErrorHint = (typeof CONNECT_ERROR_HINTS)[number];

export interface ConnectionRequest {
  id: string;
  user_id: string;
  handle: string | null;
  first_name: string;
  course: string | null;
  year_level: string | null;
  photo: { path: string; thumb: string | null } | null;
  created_at: string;
}

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

export const checkHandleAvailable = (sb: Client, handle: string) =>
  call<HandleAvailability>(sb, 'check_handle_available', { p_handle: handle });

export const setMyHandle = (sb: Client, handle: string, findable?: boolean) =>
  call<{ handle: string; can_change_after: string | null }>(sb, 'set_my_handle', {
    p_handle: handle,
    p_findable: findable ?? null,
  });

/** Null is the one and only "not found" answer. */
export const findByHandle = (sb: Client, handle: string) => call<HandleCard | null>(sb, 'find_by_handle', { p_handle: handle });

export const sendConnectionRequest = (sb: Client, userId: string) =>
  call<{ status: 'sent' | 'matched'; match_id?: string }>(sb, 'send_connection_request', { p_target: userId });

export const respondConnectionRequest = (sb: Client, requestId: string, accept: boolean) =>
  call<{ matched: boolean; match_id?: string }>(sb, 'respond_connection_request', { p_request: requestId, p_accept: accept });

export const getMyConnectionRequests = (sb: Client) => call<ConnectionRequest[]>(sb, 'get_my_connection_requests');

/** Own handle, when it was last changed and whether finding by handle is on. RLS: a student reads only their own rows. */
export async function loadMyHandle(sb: Client, userId: string) {
  const [p, s] = await Promise.all([
    sb.from('profiles').select('handle, handle_changed_at').eq('id', userId).single(),
    sb.from('user_settings').select('findable_by_handle').eq('user_id', userId).single(),
  ]);
  if (p.error) throw new RpcError(p.error.message, p.error.code);
  const changedAt: string | null = p.data.handle_changed_at ?? null;
  const next = changedAt ? new Date(new Date(changedAt).getTime() + HANDLE_CHANGE_DAYS * 86_400_000) : null;
  return {
    handle: (p.data.handle as string | null) ?? null,
    canChangeAfter: next && next.getTime() > Date.now() ? next : null,
    findable: s.data?.findable_by_handle !== false,
  };
}

export async function setFindableByHandle(sb: Client, userId: string, findable: boolean) {
  const { error } = await sb.from('user_settings').update({ findable_by_handle: findable }).eq('user_id', userId);
  if (error) throw new RpcError(error.message, error.code);
}

/** Staff only. Returns nothing; the student gets a notice and can pick a new handle straight away. */
export const adminResetHandle = (sb: Client, userId: string, note: string) =>
  call<void>(sb, 'admin_reset_handle', { p_user: userId, p_note: note });

export function handleLink(origin: string, handle: string): string {
  return `${origin.replace(/\/$/, '')}/@${handle}`;
}
