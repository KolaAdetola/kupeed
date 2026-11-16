import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/**
 * Admin -> Interest tags. Needs migration 20261205000000_interest_tags_admin.sql. Every function is admins only and writes an
 * audit line; the database checks the role, this file only calls it.
 */

export type InterestTagStatus = 'active' | 'archived';

export interface AdminInterestCategory {
  id: number;
  label: string;
  sort_order: number;
}

export interface AdminInterestTag {
  id: number;
  label: string;
  emoji: string | null;
  category_id: number | null;
  status: InterestTagStatus;
  sort_order: number;
  /** How many students have it. */
  users: number;
}

export const INTEREST_LABEL_MAX = 24;

/** Why a save was refused (the error's hint). */
export type InterestTagProblem = 'empty' | 'too_long' | 'unavailable' | 'taken' | 'category' | 'emoji' | 'in_use' | 'into_archived';

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

export const adminInterestTags = (sb: Client) =>
  call<{ categories: AdminInterestCategory[]; tags: AdminInterestTag[] }>(sb, 'admin_interest_tags');

/** Add (id null) or edit. Returns the tag's id. */
export const adminSaveInterestTag = (sb: Client, id: number | null, label: string, emoji: string | null, categoryId: number) =>
  call<number>(sb, 'admin_save_interest_tag', { p_id: id, p_label: label, p_emoji: emoji, p_category_id: categoryId });

export const adminReorderInterestTags = (sb: Client, categoryId: number, ids: number[]) =>
  call<void>(sb, 'admin_reorder_interest_tags', { p_category_id: categoryId, p_ids: ids });

export const adminSetInterestTagStatus = (sb: Client, id: number, status: InterestTagStatus) =>
  call<void>(sb, 'admin_set_interest_tag_status', { p_id: id, p_status: status });

/** Only for a tag nobody has (hint 'in_use' otherwise). */
export const adminDeleteInterestTag = (sb: Client, id: number) => call<void>(sb, 'admin_delete_interest_tag', { p_id: id });

/** Moves everyone from `fromId` to `intoId` (never past 8 tags), then archives `fromId`. */
export const adminMergeInterestTags = (sb: Client, fromId: number, intoId: number) =>
  call<{ moved: number; already_had_both: number }>(sb, 'admin_merge_interest_tags', { p_from: fromId, p_into: intoId });

export const adminSaveInterestCategory = (sb: Client, id: number | null, label: string) =>
  call<number>(sb, 'admin_save_interest_category', { p_id: id, p_label: label });

export const adminReorderInterestCategories = (sb: Client, ids: number[]) =>
  call<void>(sb, 'admin_reorder_interest_categories', { p_ids: ids });

/** Moves one item up or down in a list (for the keyboard-friendly reorder buttons). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
