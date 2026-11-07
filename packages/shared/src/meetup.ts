import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';
import { CAMPUS_TIMEZONE } from './drop';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** Needs migrations 20261117000000_meetup_message_kind.sql and 20261117000001_safe_meetup.sql. */

export type PlanStatus = 'proposed' | 'accepted' | 'declined' | 'cancelled' | 'done';

/** The icons a meetup spot can have (the database allows exactly these). */
export const SPOT_ICONS = ['map-pin', 'coffee', 'book-open', 'utensils', 'trees', 'building', 'sun', 'users'] as const;
export type SpotIcon = (typeof SPOT_ICONS)[number];

export interface MeetupSpot {
  id: string;
  name: string;
  description: string;
  tags: string[];
  icon: SpotIcon;
  /** A paid-for place: shows a "Sponsored" pill and the deal. */
  is_sponsored: boolean;
  deal: string | null;
}

export interface MeetupPlan {
  id: string;
  /** True when I sent this invite. */
  mine: boolean;
  status: PlanStatus;
  starts_at: string;
  check_in_at: string;
  spot: MeetupSpot;
  /** True once I've tapped "All good". */
  checked_in: boolean;
}

/** What a trusted friend sees on the public page. These fields, and nothing else. */
export interface SharedPlan {
  sharer_first_name: string;
  match_first_name: string;
  match_verified: boolean;
  spot_name: string;
  starts_at: string;
  check_in_at: string;
  checked_in: boolean;
}

export interface DueCheckIn {
  plan_id: string;
  match_id: string;
  first_name: string;
  spot_name: string;
  starts_at: string;
}

function fail(error: { message: string; code?: string; hint?: string | null } | null): void {
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

/** Active places on the student's campus (the database only lets them see active ones). */
export async function loadMeetupSpots(sb: Client): Promise<MeetupSpot[]> {
  const { data, error } = await sb
    .from('meetup_spots')
    .select('id, name, description, tags, icon, is_sponsored, deal')
    .eq('is_active', true)
    .order('sort')
    .order('name');
  fail(error);
  return (data ?? []) as MeetupSpot[];
}

export async function getMatchMeetups(sb: Client, matchId: string): Promise<MeetupPlan[]> {
  const { data, error } = await sb.rpc('get_match_meetups', { p_match: matchId });
  fail(error);
  return (data ?? []) as MeetupPlan[];
}

export async function proposeMeetup(sb: Client, matchId: string, spotId: string, startsAt: string): Promise<string> {
  const { data, error } = await sb.rpc('propose_meetup', { p_match: matchId, p_spot: spotId, p_starts_at: startsAt });
  fail(error);
  return data as string;
}

export async function respondMeetup(sb: Client, planId: string, accept: boolean) {
  const { error } = await sb.rpc('respond_meetup', { p_plan: planId, p_accept: accept });
  fail(error);
}

export async function cancelMeetup(sb: Client, planId: string) {
  const { error } = await sb.rpc('cancel_meetup', { p_plan: planId });
  fail(error);
}

export async function checkIn(sb: Client, planId: string) {
  const { error } = await sb.rpc('check_in', { p_plan: planId });
  fail(error);
}

/** Returns the secret token. Build the link with `planShareUrl`. */
export async function createPlanShare(sb: Client, planId: string): Promise<string> {
  const { data, error } = await sb.rpc('create_plan_share', { p_plan: planId });
  fail(error);
  return data as string;
}

export async function getDueCheckIn(sb: Client): Promise<DueCheckIn | null> {
  const { data, error } = await sb.rpc('get_due_check_in');
  fail(error);
  return (data ?? null) as DueCheckIn | null;
}

/** For the public page: works without signing in. Null when the link is unknown or has expired. */
export async function getSharedPlan(sb: Client, token: string): Promise<SharedPlan | null> {
  const { data, error } = await sb.rpc('get_shared_plan', { p_token: token });
  fail(error);
  return (data ?? null) as SharedPlan | null;
}

export const planShareUrl = (origin: string, token: string) => `${origin}/p/${token}`;

// ---- Picking a time --------------------------------------------------------------------------------

/** Lagos has no daylight saving, so it is always UTC+1. */
const LAGOS_OFFSET = '+01:00';
/** Times we suggest: on the hour, 9am to 5pm. Anything else can still be picked, with a gentle note. */
export const DAYLIGHT_HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17] as const;
const DAYLIGHT_FROM = 7; // 7:00 up to (not including) 18:00 counts as daylight
const DAYLIGHT_UNTIL = 18;

function lagosParts(date: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CAMPUS_TIMEZONE, ...options }).format(date);
}

/** "2026-11-08" for the given day in Lagos, `offset` days from `now`. */
function lagosDate(now: Date, offset: number): string {
  const [y, m, d] = lagosParts(now, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

/** An ISO time (with the Lagos offset) for `hhmm` ("14:00") on the day `offset` days from now. */
export function lagosTime(now: Date, offset: number, hhmm: string): string {
  return `${lagosDate(now, offset)}T${hhmm}:00${LAGOS_OFFSET}`;
}

export interface DayChoice {
  offset: number;
  /** "Today", "Tomorrow", "Sat 14 Nov" */
  label: string;
}

/** The next seven days, starting today. */
export function dayChoices(now: Date): DayChoice[] {
  return Array.from({ length: 7 }, (_, offset) => {
    const noon = new Date(`${lagosDate(now, offset)}T12:00:00${LAGOS_OFFSET}`);
    const label =
      offset === 0
        ? 'Today'
        : offset === 1
          ? 'Tomorrow'
          : new Intl.DateTimeFormat('en-NG', { timeZone: CAMPUS_TIMEZONE, weekday: 'short', day: 'numeric', month: 'short' }).format(noon);
    return { offset, label };
  });
}

/** "9:00 am", "2:00 pm" */
export function hourLabel(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${hour < 12 ? 'am' : 'pm'}`;
}

/** Is this time in daylight in Lagos? Used to add a calm note when someone picks an evening or night time. */
export function isDaylight(iso: string): boolean {
  const hour = Number(lagosParts(new Date(iso), { hour: '2-digit', hourCycle: 'h23' }));
  return hour >= DAYLIGHT_FROM && hour < DAYLIGHT_UNTIL;
}

/** At least 30 minutes away, which is what the database also requires. */
export const isBookable = (iso: string, now = new Date()) => Date.parse(iso) >= now.getTime() + 30 * 60_000;

/** "Sat 14 Nov, 2:00 pm" in Lagos time. */
export function formatPlanTime(iso: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('en-NG', { timeZone: CAMPUS_TIMEZONE, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat('en-NG', { timeZone: CAMPUS_TIMEZONE, hour: 'numeric', minute: '2-digit', hour12: true })
    .format(d)
    .toLowerCase();
  return `${day}, ${time}`;
}
