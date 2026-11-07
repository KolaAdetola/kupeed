import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

/**
 * Chat data for the two people in a match. Direct reads and writes on the
 * student's own conversation: row-level security only lets members of an active
 * match see or send messages. Everything about *other people* still goes through
 * the RPCs in rpc.ts.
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

const MESSAGE_COLUMNS = 'id, match_id, sender_id, kind, body, sticker, starter_id, reply_to, plan_id, game_session_id, couple_id, created_at, read_at';

/** Newest page first from the database, returned oldest-to-newest so it can be rendered as-is. */
export async function loadMessages(sb: Client, matchId: string, before?: string): Promise<ChatMessage[]> {
  let q = sb
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('match_id', matchId)
    .order('created_at', { ascending: false })
    .limit(CHAT_PAGE_SIZE);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q;
  fail(error);
  return ((data ?? []) as ChatMessage[]).reverse();
}

async function insertMessage(
  sb: Client,
  row: {
    match_id: string;
    sender_id: string;
    kind: MessageKind;
    body?: string;
    sticker?: string;
    starter_id?: number;
    reply_to?: string | null;
  },
): Promise<ChatMessage> {
  const { data, error } = await sb.from('messages').insert(row).select(MESSAGE_COLUMNS).single();
  fail(error);
  return data as ChatMessage;
}

/** `replyTo` is the id of the message being answered. The database checks it's in the same conversation. */
export const sendText = (sb: Client, matchId: string, senderId: string, body: string, replyTo?: string | null) =>
  insertMessage(sb, { match_id: matchId, sender_id: senderId, kind: 'text', body: body.trim(), reply_to: replyTo ?? null });

export const sendSticker = (sb: Client, matchId: string, senderId: string, sticker: string, replyTo?: string | null) =>
  insertMessage(sb, { match_id: matchId, sender_id: senderId, kind: 'sticker', sticker, reply_to: replyTo ?? null });

export const sendStarter = (
  sb: Client,
  matchId: string,
  senderId: string,
  starter: ConversationStarter,
  replyTo?: string | null,
) =>
  insertMessage(sb, {
    match_id: matchId,
    sender_id: senderId,
    kind: 'starter',
    body: starter.text,
    starter_id: starter.id,
    reply_to: replyTo ?? null,
  });

/** Fetches specific messages, for quotes that point at something older than the loaded page. */
export async function loadMessagesByIds(sb: Client, matchId: string, ids: string[]): Promise<ChatMessage[]> {
  if (ids.length === 0) return [];
  const { data, error } = await sb.from('messages').select(MESSAGE_COLUMNS).eq('match_id', matchId).in('id', ids);
  fail(error);
  return (data ?? []) as ChatMessage[];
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
