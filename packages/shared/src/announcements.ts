import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/**
 * Announcements in the app: a banner on Today and Matches, and the read-only "Kupeed Team" chat. Needs migration
 * 20261210000000_announcements.sql. Students read them only through these functions. The Team chat is not a match: it is never
 * in matches or messages, can't be replied to, reported or unmatched, and never counts toward match numbers or the cap.
 */

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  link_url: string | null;
  link_label: string | null;
  /** When it went live. */
  at: string;
}

export interface TeamChat {
  /** Messages after this are the ones that were unread when the chat was opened. */
  read_from: string | null;
  messages: AnnouncementItem[];
}

export interface TeamChatSummary {
  last: { title: string; at: string } | null;
  unread: number;
}

/** Fired after the Team chat is read, so the Matches tab dot goes away without a reload. */
export const TEAM_CHAT_READ_EVENT = 'kupeed:team-chat-read';

async function rpc<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

export const getAnnouncementBanner = (sb: Client) => rpc<AnnouncementItem | null>(sb, 'get_announcement_banner');
export const dismissAnnouncement = (sb: Client, id: string) => rpc<void>(sb, 'dismiss_announcement', { p_announcement: id });
export const getTeamChat = (sb: Client) => rpc<TeamChat>(sb, 'get_team_chat');
export const getTeamChatSummary = (sb: Client) => rpc<TeamChatSummary>(sb, 'get_team_chat_summary');

export async function markTeamChatRead(sb: Client): Promise<void> {
  await rpc<void>(sb, 'mark_team_chat_read');
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TEAM_CHAT_READ_EVENT));
}

/** A path inside the app ("/campus"), as opposed to an https:// link that opens in a new tab. The database allows only these two. */
export function isInternalLink(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//');
}

/** The same rule the database checks, so the admin form can say what's wrong before saving. */
export function announcementLinkProblem(url: string): 'invalid' | null {
  const u = url.trim();
  if (!u) return null;
  if (u.length > 500 || /\s/.test(u)) return 'invalid';
  return u.startsWith('https://') || isInternalLink(u) ? null : 'invalid';
}
