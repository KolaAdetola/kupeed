import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/**
 * "Your vibe": the optional questionnaire. Needs migration 20261206000000_vibe_questions.sql.
 * A student reads the active questions and writes only their OWN answers (RLS); nobody else can read raw answers.
 * Matching adds +2 per answer two people share (at most +8), and a feed card can show one of them.
 */

export interface VibeQuestion {
  id: number;
  prompt: string;
  options: { id: number; label: string }[];
}

/** One answer you both picked, shown on a feed card as a conversation starter. */
export interface SharedAnswer {
  question: string;
  answer: string;
}

function fail(error: { message: string; code?: string; hint?: string | null } | null): void {
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

/** The active questions in order, each with its active options, and this student's answers (question id -> option id). */
export async function loadVibe(sb: Client, userId: string): Promise<{ questions: VibeQuestion[]; answers: Record<number, number> }> {
  const [q, o, a] = await Promise.all([
    sb.from('vibe_questions').select('id, prompt').eq('status', 'active').order('sort_order'),
    sb.from('vibe_options').select('id, question_id, label').eq('status', 'active').order('sort_order'),
    sb.from('profile_answers').select('question_id, answer_id').eq('user_id', userId),
  ]);
  for (const r of [q, o, a]) fail(r.error);
  const questions = (q.data ?? [])
    .map((x) => ({
      id: x.id as number,
      prompt: x.prompt as string,
      options: (o.data ?? []).filter((y) => y.question_id === x.id).map((y) => ({ id: y.id as number, label: y.label as string })),
    }))
    .filter((x) => x.options.length > 1);
  const answers: Record<number, number> = {};
  for (const r of a.data ?? []) answers[r.question_id as number] = r.answer_id as number;
  return { questions, answers };
}

export async function saveVibeAnswer(sb: Client, userId: string, questionId: number, optionId: number) {
  const { error } = await sb
    .from('profile_answers')
    .upsert({ user_id: userId, question_id: questionId, answer_id: optionId, answered_at: new Date().toISOString() }, { onConflict: 'user_id,question_id' });
  fail(error);
}

export async function clearVibeAnswer(sb: Client, userId: string, questionId: number) {
  const { error } = await sb.from('profile_answers').delete().eq('user_id', userId).eq('question_id', questionId);
  fail(error);
}

/**
 * The one gentle reminder. The server says yes at most once ever (and records it), only to someone with no answers who has
 * had a batch. Shared per page load, so a component mounting twice can't use up the one chance and then hide it.
 */
let nudge: Promise<{ show: boolean; questions: number }> | null = null;
export function takeVibeNudge(sb: Client) {
  nudge ??= (async () => {
    const { data, error } = await sb.rpc('take_vibe_nudge');
    if (error) return { show: false, questions: 0 };
    return data as { show: boolean; questions: number };
  })();
  return nudge;
}

// ---- Admin (admins only; the database checks) -----------------------------------------------------------------------
export interface AdminVibeQuestion {
  id: number;
  prompt: string;
  status: 'active' | 'archived';
  sort_order: number;
  /** How many students answered (a count, never who or what). */
  answered: number;
  options: { id: number; label: string; status: 'active' | 'archived'; sort_order: number }[];
}

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

export const adminVibeQuestions = (sb: Client) => call<AdminVibeQuestion[]>(sb, 'admin_vibe_questions');
export const adminSaveVibeQuestion = (sb: Client, id: number | null, prompt: string) =>
  call<number>(sb, 'admin_save_vibe_question', { p_id: id, p_prompt: prompt });
export const adminSaveVibeOption = (sb: Client, id: number | null, questionId: number, label: string) =>
  call<number>(sb, 'admin_save_vibe_option', { p_id: id, p_question: questionId, p_label: label });
export const adminSetVibeStatus = (sb: Client, kind: 'question' | 'option', id: number, status: 'active' | 'archived') =>
  call<void>(sb, 'admin_set_vibe_status', { p_kind: kind, p_id: id, p_status: status });
/** questionId null = the order of the questions; otherwise the order of that question's answers. */
export const adminReorderVibe = (sb: Client, questionId: number | null, ids: number[]) =>
  call<void>(sb, 'admin_reorder_vibe', { p_question: questionId, p_ids: ids });
