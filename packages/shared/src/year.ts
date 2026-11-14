import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';
import type { YearLevel } from './types';
import type { CampusState } from './multicampus';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

export const YEAR_LEVELS: YearLevel[] = ['100L', '200L', '300L', '400L', '500L', 'PG'];

/** What get_year_status() tells a student about the year levels that can use Kupeed right now. */
export interface YearStatus {
  allowed: YearLevel[];
  year_level: YearLevel | null;
  /** True for someone who finished setup at a level that's closed: they see the "not open yet" screen. */
  closed: boolean;
  waitlisted: boolean;
  /** The student's campus, if they have one yet. */
  campus?: { name: string; short_name: string; status: string } | null;
  /** live | prelaunch | paused | setting_up | requested | none. Anything but live is a calm full-screen notice. */
  campus_state?: CampusState;
}

/** Needs migration 20261116000000_year_levels.sql; callers treat a failure as "everything open". */
export async function getYearStatus(sb: Client): Promise<YearStatus> {
  const { data, error } = await sb.rpc('get_year_status');
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as YearStatus;
}

/** Year level can only be set during setup, and only to an open level. */
export async function setMyYearLevel(sb: Client, level: YearLevel) {
  const { error } = await sb.rpc('set_my_year_level', { p_level: level });
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

/** "Notify me when it opens". Only a note that this student asked; nothing is sent from here. */
export async function setYearWaitlist(sb: Client, userId: string, on: boolean) {
  const { error } = on
    ? await sb.from('year_level_waitlist').upsert({ user_id: userId }, { onConflict: 'user_id' })
    : await sb.from('year_level_waitlist').delete().eq('user_id', userId);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

/** The levels that are NOT open, in order. */
export const closedLevels = (allowed: YearLevel[]) => YEAR_LEVELS.filter((l) => !allowed.includes(l));

/** "100L", "100L and 200L", "100L, 200L and 400L". */
export function listLevels(levels: YearLevel[]): string {
  if (levels.length <= 1) return levels.join('');
  return `${levels.slice(0, -1).join(', ')} and ${levels[levels.length - 1]}`;
}

/**
 * The year level someone admitted in `admissionYear` would be at today, assuming a session starts in
 * September: admitted 2025, now November 2026 → 200L. Returns null past 500L (postgraduate or unclear).
 * Used by the verification queue to flag an ID whose admission year points at a closed level.
 */
export function levelForAdmissionYear(admissionYear: number, now = new Date()): YearLevel | null {
  const sessionStart = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  const n = sessionStart - admissionYear + 1;
  return n >= 1 && n <= 5 ? (`${n}00L` as YearLevel) : null;
}
