import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** Needs migrations 20261119000000_game_message_kinds.sql and 20261119000001_games.sql. */

export type GameType = 'this_or_that' | 'two_truths' | 'tic_tac_toe';
export type GameStatus = 'invited' | 'active' | 'finished' | 'declined' | 'quit' | 'expired';

export interface TicTacToeState {
  board: (null | 'x' | 'o')[];
  /** user id → their mark. The inviter is always x. */
  marks: Record<string, 'x' | 'o'>;
}

export interface ThisOrThatQuestion {
  id: number;
  question: string;
  a: string;
  b: string;
  icon: string;
}
export interface ThisOrThatState {
  questions: ThisOrThatQuestion[];
  /** How many questions each person has answered. Never WHAT they answered, until the reveal. */
  counts: Record<string, number>;
  reveal?: { answers: Record<string, (0 | 1)[]>; matches: number };
}

export interface TwoTruthsState {
  phase: 'writing' | 'guessing' | 'revealed';
  writer: string;
  round: number;
  writers_done: string[];
  statements?: string[];
  guess?: number | null;
  /** Which statement was the lie. Only filled in at the reveal. */
  lie?: number | null;
}

export interface GameSession {
  id: string;
  match_id: string;
  game_type: GameType;
  status: GameStatus;
  invited_by: string;
  turn_user_id: string | null;
  winner_id: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  /** What both people may see. Shape depends on game_type (see the state types above). */
  state: Record<string, unknown>;
  /** What only I may see: my own answers in This or That, or the lie I picked in Two Truths. */
  mine: { answers?: (0 | 1)[]; lie?: number };
}

/** The games in the "Play together" sheet, in order. Ayò is shown locked. */
export const GAME_LIST: { type: GameType | 'ayo'; available: boolean }[] = [
  { type: 'this_or_that', available: true },
  { type: 'two_truths', available: true },
  { type: 'tic_tac_toe', available: true },
  { type: 'ayo', available: false },
];

/** Invites older than this stop working (the database enforces it). */
export const GAME_INVITE_HOURS = 24;
export const THIS_OR_THAT_ROUNDS = 5;
export const STATEMENT_MAX_LENGTH = 120;

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

export const getMatchGames = async (sb: Client, matchId: string) =>
  (await call<GameSession[] | null>(sb, 'get_match_games', { p_match: matchId })) ?? [];
export const getGame = (sb: Client, sessionId: string) => call<GameSession | null>(sb, 'get_game', { p_session: sessionId });
export const inviteGame = (sb: Client, matchId: string, type: GameType) =>
  call<GameSession>(sb, 'invite_game', { p_match: matchId, p_type: type });
export const respondGame = (sb: Client, sessionId: string, accept: boolean) =>
  call<GameSession>(sb, 'respond_game', { p_session: sessionId, p_accept: accept });
export const makeMove = (sb: Client, sessionId: string, move: Record<string, unknown>) =>
  call<GameSession>(sb, 'make_move', { p_session: sessionId, p_move: move });
export const quitGame = (sb: Client, sessionId: string) => call<GameSession>(sb, 'quit_game', { p_session: sessionId });

export const isOpen = (s: Pick<GameSession, 'status'>) => s.status === 'invited' || s.status === 'active';

// Typed views of the state, so screens don't cast it all over the place.
export const tttState = (s: GameSession) => s.state as unknown as TicTacToeState;
export const totState = (s: GameSession) => s.state as unknown as ThisOrThatState;
export const twoState = (s: GameSession) => s.state as unknown as TwoTruthsState;

/** The first question the two of you disagreed on, for "Talk about the 8am thing". */
export function firstDisagreement(s: GameSession, meId: string): { question: ThisOrThatQuestion; mine: 0 | 1; theirs: 0 | 1 } | null {
  const st = totState(s);
  if (!st.reveal) return null;
  const ids = Object.keys(st.reveal.answers);
  const otherId = ids.find((i) => i !== meId);
  if (!otherId) return null;
  const mine = st.reveal.answers[meId];
  const theirs = st.reveal.answers[otherId];
  for (let i = 0; i < st.questions.length; i++) {
    if (mine?.[i] !== theirs?.[i]) return { question: st.questions[i], mine: mine[i], theirs: theirs[i] };
  }
  return null;
}

/** A playful opener about the disagreement, put in the chat box (not sent). */
export const topicText = (q: ThisOrThatQuestion, mine: 0 | 1) => `${q.question} I said ${mine === 0 ? q.a : q.b}. Defend yours?`;
