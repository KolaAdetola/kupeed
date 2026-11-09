import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

/**
 * Chat data for the two people in a match. Message text is encrypted in the database, so there is no direct
 * read or write of it: sending and reading go through send_message, get_messages, get_message and
 * get_messages_by_ids, which check that you are in the match and decrypt only for you. Reactions are still
 * plain rows under row-level security. Everything about *other people* goes through the RPCs in rpc.ts.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

export type MessageKind = 'text' | 'sticker' | 'starter' | 'meetup' | 'game_invite' | 'game_result' | 'couple_request';

export interface ChatMessage {
  id: string;
  match_id: string;
  sender_id: string;
  kind: MessageKind;
  body: string | null;
  sticker: string | null;
  starter_id: number | null;
  /** The earlier message this one answers (a swipe-to-reply quote), if any. */
  reply_to: string | null;
  /** For a 'meetup' message: the plan the invite card shows. */
  plan_id: string | null;
  /** For a game card or result: the game session it belongs to. */
  game_session_id: string | null;
  /** For a "make it official" card: the couple it belongs to. */
  couple_id: string | null;
  created_at: string;
  read_at: string | null;
}

export interface ChatReaction {
  message_id: string;
  user_id: string;
  sticker: string;
}

export interface ConversationStarter {
  id: number;
  text: string;
}

export interface ReportCategory {
  id: number;
  slug: string;
  label: string;
}

export const MESSAGE_MAX_LENGTH = 1000;
export const REPORT_DETAILS_MAX_LENGTH = 2000;
export const CHAT_PAGE_SIZE = 40;

/** Slugs are what the database stores (^[a-z0-9_-]{1,32}$). The glyph is only for display. */
export const STICKERS = [
  { slug: 'heart', label: 'Heart', glyph: '💛', reaction: true },
  { slug: 'lol', label: 'Laughing', glyph: '😂', reaction: true },
  { slug: 'fire', label: 'Fire', glyph: '🔥', reaction: true },
  { slug: 'eyes', label: 'Eyes', glyph: '👀', reaction: true },
  { slug: 'clap', label: 'Clapping', glyph: '👏', reaction: true },
  { slug: 'wave', label: 'Wave', glyph: '👋', reaction: true },
  { slug: 'coffee', label: 'Coffee', glyph: '☕', reaction: false },
  { slug: 'jollof', label: 'Jollof', glyph: '🍛', reaction: false },
  { slug: 'party', label: 'Party', glyph: '🎉', reaction: false },
  { slug: 'books', label: 'Books', glyph: '📚', reaction: false },
  { slug: 'sun', label: 'Sunshine', glyph: '☀️', reaction: false },
  { slug: 'plead', label: 'Pleading', glyph: '🥺', reaction: false },
] as const;

export const REACTIONS = STICKERS.filter((s) => s.reaction);

export function findSticker(slug: string | null | undefined) {
  return STICKERS.find((s) => s.slug === slug);
}

function fail(error: { message: string; code?: string; hint?: string | null } | null): void {
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

async function callRpc<T>(sb: Client, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  fail(error);
  return data as T;
}

/** Newest page first from the database, returned oldest-to-newest so it can be rendered as-is. */
export async function loadMessages(sb: Client, matchId: string, before?: string): Promise<ChatMessage[]> {
  const data = await callRpc<ChatMessage[] | null>(sb, 'get_messages', {
    p_match: matchId,
    p_before: before ?? null,
    p_limit: CHAT_PAGE_SIZE,
  });
  return data ?? [];
}

/** One message by id. A Realtime event only says "something arrived"; this is how the text is fetched. */
export async function loadMessage(sb: Client, id: string): Promise<ChatMessage> {
  return callRpc<ChatMessage>(sb, 'get_message', { p_id: id });
}

function send(
  sb: Client,
  matchId: string,
  row: { kind: MessageKind; body?: string; sticker?: string; starter_id?: number; reply_to?: string | null },
): Promise<ChatMessage> {
  return callRpc<ChatMessage>(sb, 'send_message', {
    p_match: matchId,
    p_kind: row.kind,
    p_body: row.body ?? null,
    p_sticker: row.sticker ?? null,
    p_starter_id: row.starter_id ?? null,
    p_reply_to: row.reply_to ?? null,
  });
}

/** `replyTo` is the id of the message being answered. The database checks it's in the same conversation. */
export const sendText = (sb: Client, matchId: string, body: string, replyTo?: string | null) =>
  send(sb, matchId, { kind: 'text', body: body.trim(), reply_to: replyTo ?? null });

export const sendSticker = (sb: Client, matchId: string, sticker: string, replyTo?: string | null) =>
  send(sb, matchId, { kind: 'sticker', sticker, reply_to: replyTo ?? null });

/** The wording of a starter comes from the database's list, by id. */
export const sendStarter = (sb: Client, matchId: string, starter: ConversationStarter, replyTo?: string | null) =>
  send(sb, matchId, { kind: 'starter', starter_id: starter.id, reply_to: replyTo ?? null });

/** Fetches specific messages, for quotes that point at something older than the loaded page. */
export async function loadMessagesByIds(sb: Client, matchId: string, ids: string[]): Promise<ChatMessage[]> {
  if (ids.length === 0) return [];
  return (await callRpc<ChatMessage[] | null>(sb, 'get_messages_by_ids', { p_match: matchId, p_ids: ids })) ?? [];
}

export async function loadStarters(sb: Client): Promise<ConversationStarter[]> {
  const { data, error } = await sb.from('conversation_starters').select('id, text').eq('is_active', true).order('sort');
  fail(error);
  return (data ?? []) as ConversationStarter[];
}

export async function loadReactions(sb: Client, messageIds: string[]): Promise<ChatReaction[]> {
  if (messageIds.length === 0) return [];
  const { data, error } = await sb.from('message_reactions').select('message_id, user_id, sticker').in('message_id', messageIds);
  fail(error);
  return (data ?? []) as ChatReaction[];
}

/** One reaction per person per message: reacting again replaces the old one. */
export async function setReaction(sb: Client, messageId: string, userId: string, sticker: string) {
  const { error } = await sb
    .from('message_reactions')
    .upsert({ message_id: messageId, user_id: userId, sticker }, { onConflict: 'message_id,user_id' });
  fail(error);
}

export async function clearReaction(sb: Client, messageId: string, userId: string) {
  const { error } = await sb.from('message_reactions').delete().eq('message_id', messageId).eq('user_id', userId);
  fail(error);
}

export async function loadReportCategories(sb: Client): Promise<ReportCategory[]> {
  const { data, error } = await sb.from('report_categories').select('id, slug, label').eq('is_active', true).order('sort');
  fail(error);
  return (data ?? []) as ReportCategory[];
}
