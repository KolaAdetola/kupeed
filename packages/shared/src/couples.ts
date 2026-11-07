import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';
import { BUCKETS, compressImage } from './storage';
import { CAMPUS_TIMEZONE } from './drop';
import type { ProfileCard } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** Needs migrations 20261120000000_couple_message_kind.sql and 20261120000001_couples.sql. */

export type CoupleStatus = 'requested' | 'active' | 'ended';

export interface Couple {
  id: string;
  user_a: string;
  user_b: string;
  match_id: string;
  status: CoupleStatus;
  requested_by: string;
  started_at: string | null;
  ended_at: string | null;
  ended_by: string | null;
  memories_keep_until: string | null;
}

/** Just enough for the tab bar: is there an open couple, and which chat is it. */
export interface CoupleStatusInfo {
  couple_id: string;
  status: 'requested' | 'active';
  match_id: string;
  requested_by: string;
  started_at: string | null;
}

export type Milestone =
  | { kind: 'struck'; at: string }
  | { kind: 'first_message'; at: string; snippet: string | null }
  | { kind: 'first_date'; at: string; place: string | null }
  | { kind: 'official'; at: string }
  | { kind: 'anniversary'; at: string; months: number };

export interface CoupleNote {
  id: string;
  mine: boolean;
  body: string;
  created_at: string;
}

export interface CoupleHome {
  couple: {
    id: string;
    status: CoupleStatus;
    match_id: string;
    started_at: string | null;
    ended_at: string | null;
    memories_keep_until: string | null;
    matched_at: string;
  };
  me: ProfileCard;
  other: ProfileCard;
  next_date: { id: string; title: string; starts_at: string; place: string | null } | null;
  notes: CoupleNote[];
  milestones: Milestone[];
  /** A monthly anniversary within the last week, or null. */
  current_milestone: Extract<Milestone, { kind: 'anniversary' }> | null;
}

export interface CoupleMemory {
  id: string;
  author_id: string;
  kind: 'photo' | 'note';
  storage_path: string | null;
  caption: string | null;
  memory_date: string;
  created_at: string;
}

export const NOTE_MAX_LENGTH = 280;
export const MEMORY_CAPTION_MAX_LENGTH = 80;
export const MEMORY_PAGE_SIZE = 24;
export const COUPLE_KEEP_DAYS = 30;

function fail(error: { message: string; code?: string; hint?: string | null } | null): void {
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  fail(error);
  return data as T;
}

export const requestCouple = (sb: Client, matchId: string) => call<Couple>(sb, 'request_couple', { p_match: matchId });
export const respondCouple = (sb: Client, coupleId: string, accept: boolean) =>
  call<Couple>(sb, 'respond_couple', { p_couple: coupleId, p_accept: accept });
export const endCouple = (sb: Client, coupleId: string) => call<Couple>(sb, 'end_couple', { p_couple: coupleId });
export const getCoupleStatus = (sb: Client) => call<CoupleStatusInfo | null>(sb, 'get_couple_status');
export const getCoupleHome = (sb: Client, coupleId?: string) =>
  call<CoupleHome | null>(sb, 'get_couple_home', coupleId ? { p_couple: coupleId } : {});

/** The couple row behind a chat card (members can read it). */
export async function getCouple(sb: Client, coupleId: string): Promise<Couple | null> {
  const { data, error } = await sb
    .from('couples')
    .select('id, user_a, user_b, match_id, status, requested_by, started_at, ended_at, ended_by, memories_keep_until')
    .eq('id', coupleId)
    .maybeSingle();
  fail(error);
  return (data as Couple | null) ?? null;
}

export async function addCoupleNote(sb: Client, coupleId: string, authorId: string, body: string): Promise<void> {
  const { error } = await sb.from('couple_notes').insert({ couple_id: coupleId, author_id: authorId, body: body.trim() });
  fail(error);
}

export async function loadCoupleNotes(sb: Client, coupleId: string, limit = 50): Promise<(Omit<CoupleNote, 'mine'> & { author_id: string })[]> {
  const { data, error } = await sb
    .from('couple_notes')
    .select('id, author_id, body, created_at')
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: false })
    .limit(limit);
  fail(error);
  return (data ?? []) as (Omit<CoupleNote, 'mine'> & { author_id: string })[];
}

export async function deleteCoupleNote(sb: Client, noteId: string): Promise<void> {
  const { error } = await sb.from('couple_notes').delete().eq('id', noteId);
  fail(error);
}

const MEMORY_COLUMNS = 'id, author_id, kind, storage_path, caption, memory_date, created_at';

/** Newest memory date first, a page at a time. */
export async function loadMemories(sb: Client, coupleId: string, page = 0): Promise<CoupleMemory[]> {
  const { data, error } = await sb
    .from('couple_memories')
    .select(MEMORY_COLUMNS)
    .eq('couple_id', coupleId)
    .order('memory_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range(page * MEMORY_PAGE_SIZE, (page + 1) * MEMORY_PAGE_SIZE - 1);
  fail(error);
  return (data ?? []) as CoupleMemory[];
}

/** A photo memory: compressed in the browser (about 1080px), uploaded privately, then recorded. */
export async function addPhotoMemory(
  sb: Client,
  coupleId: string,
  authorId: string,
  file: Blob,
  caption: string,
  memoryDate: string,
): Promise<void> {
  const { blob, ext } = await compressImage(file);
  const path = `${coupleId}/${crypto.randomUUID()}.${ext}`;
  const up = await sb.storage.from(BUCKETS.coupleMemories).upload(path, blob, { contentType: blob.type, upsert: false });
  if (up.error) throw new RpcError(up.error.message);
  const { error } = await sb.from('couple_memories').insert({
    couple_id: coupleId,
    author_id: authorId,
    kind: 'photo',
    storage_path: path,
    caption: caption.trim() || null,
    memory_date: memoryDate,
  });
  if (error) {
    // Don't leave an orphan file behind if the row was refused.
    await sb.storage.from(BUCKETS.coupleMemories).remove([path]).catch(() => {});
    fail(error);
  }
}

export async function addNoteMemory(sb: Client, coupleId: string, authorId: string, text: string, memoryDate: string): Promise<void> {
  const { error } = await sb
    .from('couple_memories')
    .insert({ couple_id: coupleId, author_id: authorId, kind: 'note', caption: text.trim(), memory_date: memoryDate });
  fail(error);
}

export async function deleteMemory(sb: Client, memory: Pick<CoupleMemory, 'id' | 'storage_path'>): Promise<void> {
  const { error } = await sb.from('couple_memories').delete().eq('id', memory.id);
  fail(error);
  if (memory.storage_path) await sb.storage.from(BUCKETS.coupleMemories).remove([memory.storage_path]).catch(() => {});
}

export async function addCoupleDate(
  sb: Client,
  coupleId: string,
  createdBy: string,
  d: { title: string; startsAt: string; spotId: string | null; placeText: string | null },
): Promise<void> {
  const { error } = await sb.from('couple_dates').insert({
    couple_id: coupleId,
    created_by: createdBy,
    title: d.title.trim(),
    starts_at: d.startsAt,
    spot_id: d.spotId,
    place_text: d.placeText?.trim() || null,
  });
  fail(error);
}

// ---- Display helpers ----------------------------------------------------------------------------------

const lagos = (opts: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat('en-NG', { timeZone: CAMPUS_TIMEZONE, ...opts }).format(d);

/** "13 Nov 2026" */
export const formatCoupleDate = (iso: string) => lagos({ day: 'numeric', month: 'short', year: 'numeric' }, new Date(iso));

/** "6:00pm" */
export const formatCoupleTime = (iso: string) => lagos({ hour: 'numeric', minute: '2-digit', hour12: true }, new Date(iso)).toLowerCase().replace(' ', '');

/** { day: "SAT", date: "14" } for the date badge. */
export function dateBadge(iso: string): { day: string; date: string } {
  const d = new Date(iso);
  return { day: lagos({ weekday: 'short' }, d).toUpperCase(), date: lagos({ day: 'numeric' }, d) };
}

/** "in 2 days", "tomorrow", "today", "in 3 hours". Null once it has passed. */
export function untilLabel(iso: string, now: number): string | null {
  const ms = Date.parse(iso) - now;
  if (ms < -2 * 3600_000) return null;
  if (ms <= 0) return 'now';
  const hours = Math.floor(ms / 3600_000);
  if (hours < 24) return hours < 1 ? 'in under an hour' : hours === 1 ? 'in 1 hour' : `in ${hours} hours`;
  const days = Math.round(ms / 86_400_000);
  return days <= 1 ? 'tomorrow' : `in ${days} days`;
}

/** "1 month", "2 months", "1 year", "1 year 3 months". */
export function monthsLabel(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const years = y ? `${y} year${y > 1 ? 's' : ''}` : '';
  const mons = m ? `${m} month${m > 1 ? 's' : ''}` : '';
  return [years, mons].filter(Boolean).join(' ');
}

/** The tilt of the nth card on the memories wall: alternating, between 1 and 3 degrees. */
export const WALL_TILTS = [-2, 1.5, 2.5, -1, 3, -2.5] as const;
