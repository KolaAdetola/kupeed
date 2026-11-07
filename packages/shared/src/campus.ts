import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';
import { CAMPUS_TIMEZONE } from './drop';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** Needs migration 20261118000000_campus_tab.sql. */

export interface CampusInfo {
  name: string;
  /** Shown as a tap-to-call button in the Safety centre. Null until staff add it. */
  security_phone: string | null;
}

export interface CampusEvent {
  id: string;
  title: string;
  description: string;
  venue: string;
  starts_at: string;
  ends_at: string | null;
  price_naira: number;
  /** The little words on the sticker-style cover. */
  stickers: string[];
  /** Places left, or null when the event has no limit. Never who else is going. */
  spots_left: number | null;
  going: boolean;
}

export interface SocialPoll {
  id: string;
  title: string;
  options: string[];
  closes_at: string;
  my_option: number | null;
  /** Whole percentages: only after you've voted and enough students have. */
  results: number[] | null;
}

function fail(error: { message: string; code?: string; hint?: string | null } | null): void {
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  fail(error);
  return data as T;
}

export const getCampusInfo = (sb: Client) => call<CampusInfo | null>(sb, 'get_campus_info');
export const getCampusEvents = async (sb: Client) => (await call<CampusEvent[] | null>(sb, 'get_campus_events')) ?? [];
export const rsvpEvent = (sb: Client, eventId: string, going: boolean) =>
  call<CampusEvent>(sb, 'rsvp_event', { p_event: eventId, p_going: going });
export const getSocialPoll = (sb: Client) => call<SocialPoll | null>(sb, 'get_social_poll');
export const voteSocialPoll = (sb: Client, pollId: string, option: number) =>
  call<SocialPoll>(sb, 'vote_social_poll', { p_poll: pollId, p_option: option });

const lagos = (opts: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat('en-NG', { timeZone: CAMPUS_TIMEZONE, ...opts }).format(d);

/** "Friday, 13 November" in Lagos time. */
export const formatToday = (now: Date) => lagos({ weekday: 'long', day: 'numeric', month: 'long' }, now);

/** "Friday, 13 Nov" */
export const formatEventDay = (iso: string) => lagos({ weekday: 'long', day: 'numeric', month: 'short' }, new Date(iso));

/** { day: "FRI", date: "13" } for the white badge on an event cover. */
export function eventBadge(iso: string): { day: string; date: string } {
  const d = new Date(iso);
  return { day: lagos({ weekday: 'short' }, d).toUpperCase(), date: lagos({ day: 'numeric' }, d) };
}

/** "6:00pm to 8:30pm", or just "6:00pm". */
export function eventTimes(startsAt: string, endsAt: string | null): string {
  const t = (iso: string) => lagos({ hour: 'numeric', minute: '2-digit', hour12: true }, new Date(iso)).toLowerCase().replace(' ', '');
  return endsAt ? `${t(startsAt)} to ${t(endsAt)}` : t(startsAt);
}

/** "Free" or "₦2,000". */
export const formatPrice = (naira: number) => (naira <= 0 ? 'Free' : `₦${naira.toLocaleString('en-NG')}`);

/** "2d 14h" / "5h 12m" / "40m" until a time, or null once it has passed. */
export function timeLeft(iso: string, now: number): string | null {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return null;
  const mins = Math.floor(ms / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}
