import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AdminOverview,
  AgeRules,
  AdminReach,
  AdminSafetyInsights,
  AdminUserDetail,
  AdminUserRow,
  DailyFeed,
  DailyQuestion,
  Decision,
  DecisionResult,
  MatchSummary,
  PastChat,
  ChatInfo,
  MyVerification,
  OnboardingResult,
  ProfileCard,
  ReportResult,
  ReportSource,
  UserAction,
  UserFilter,
  MyActivity,
} from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** Error with the Postgres code, so screens can show friendly microcopy. */
export class RpcError extends Error {
  constructor(message: string, public code?: string, public hint?: string) {
    super(message);
    this.name = 'RpcError';
  }
}

async function call<T>(sb: Client, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
  return data as T;
}

// ---- Student app -------------------------------------------------------------

export const completeOnboarding = (sb: Client) => call<OnboardingResult>(sb, 'complete_onboarding');

export const submitIdVerification = (sb: Client, path: string) =>
  call<string>(sb, 'submit_id_verification', { p_id_image_path: path });

export const getMyVerification = (sb: Client) => call<MyVerification | null>(sb, 'get_my_verification');

/**
 * Today's people. Builds the next paced batch when the last one is finished and its time has come (needs migration
 * 20261129000000_suggestion_batches.sql). Safe to call twice, or from two tabs: it never builds two batches at once.
 */
export const getMyFeed = (sb: Client) => call<DailyFeed>(sb, 'get_my_feed');
/** The old name, kept so existing imports keep working. */
export const getDailyFeed = getMyFeed;

/** Needs migration 20261111000000_daily_question.sql. Null when there's no question today. */
export const getDailyQuestion = (sb: Client) => call<DailyQuestion | null>(sb, 'get_daily_question');

export const answerDailyQuestion = (sb: Client, questionId: string, option: number) =>
  call<DailyQuestion>(sb, 'answer_daily_question', { p_question: questionId, p_option: option });

/** Needs migration 20261115000000_age_rules.sql; callers fall back to 18 and 35. */
export const getAgeRules = (sb: Client) => call<AgeRules>(sb, 'get_age_rules');

export const getProfileCard = (sb: Client, userId: string) =>
  call<ProfileCard>(sb, 'get_profile_card', { p_target: userId });

export const recordDecision = (sb: Client, userId: string, decision: Decision) =>
  call<DecisionResult>(sb, 'record_decision', { p_target: userId, p_decision: decision });

/** Takes back your own decision within 10 seconds, if it didn't make a match. Needs 20261207000000_undo_decision.sql. */
export const undoDecision = (sb: Client, userId: string) => call<{ undone: boolean }>(sb, 'undo_decision', { p_target: userId });

/**
 * Activity: only your OWN actions. The people you said Interested to (not matched yet) and the requests you sent. Never who
 * said Interested to you, and a declined request looks exactly like a waiting one. Needs 20261208000000_activity.sql.
 */
export const getMyActivity = (sb: Client) => call<MyActivity>(sb, 'get_my_activity');
/** Silent: the other person is never told. */
export const withdrawInterest = (sb: Client, userId: string) => call<void>(sb, 'withdraw_interest', { p_target: userId });
/** Silent: the request leaves their inbox (or, if it was already declined, it simply stays declined). */
export const withdrawConnectionRequest = (sb: Client, requestId: string) =>
  call<void>(sb, 'withdraw_connection_request', { p_request: requestId });

/** The student's own photo state: locked (no photo, no picks), pending (waiting for review), hidden (not shown to others). */
export const getMyPhotoGate = (sb: Client) =>
  call<{ locked: boolean; pending: boolean; hidden: boolean }>(sb, 'get_my_photo_gate');

export const getMyMatches = (sb: Client) => call<MatchSummary[]>(sb, 'get_my_matches');

export const markRead = (sb: Client, matchId: string) => call<number>(sb, 'mark_read', { p_match: matchId });

export const unmatch = (sb: Client, matchId: string) => call<void>(sb, 'unmatch', { p_match: matchId });

/** Ended chats you can still read (read-only). Needs migration 20261203000000_past_chats.sql. */
export const getPastChats = (sb: Client) => call<PastChat[]>(sb, 'get_past_chats');

/** One chat, active or past. Null = not yours, or no longer in your view (deleted for you, or removed by a block). */
export const getChat = (sb: Client, matchId: string) => call<ChatInfo | null>(sb, 'get_chat', { p_match: matchId });

/** "Delete for me": a past chat leaves your own view. The other person keeps theirs. */
export const deleteChatForMe = (sb: Client, matchId: string) => call<void>(sb, 'delete_chat_for_me', { p_match: matchId });

export const blockUser = (sb: Client, userId: string) => call<void>(sb, 'block_user', { p_target: userId });

export const submitReport = (
  sb: Client,
  args: {
    reportedId: string;
    categoryId: number;
    source: ReportSource;
    matchId?: string | null;
    details?: string | null;
    includeChat?: boolean;
    alsoBlock?: boolean;
  },
) =>
  call<ReportResult>(sb, 'submit_report', {
    p_reported: args.reportedId,
    p_category_id: args.categoryId,
    p_source: args.source,
    p_match_id: args.matchId ?? null,
    p_details: args.details ?? null,
    p_include_chat: args.includeChat ?? true,
    p_also_block: args.alsoBlock ?? true,
  });

// ---- Admin dashboard ---------------------------------------------------------

export const isStaff = (sb: Client) => call<boolean>(sb, 'is_staff');

export const adminOverview = (sb: Client, days = 30, campusId: string | null = null) =>
  call<AdminOverview>(sb, 'admin_overview', { p_days: days, p_campus: campusId });

/** Verified students with no approved photo, so nobody can see them. Needs 20261211000000_photo_gate.sql. */
export const adminPhotoStuck = (sb: Client, campusId: string | null = null) =>
  call<{ no_photo: number; finished_setup: number; gate_on: boolean }>(sb, 'admin_photo_stuck', { p_campus: campusId });

/** Needs migration 20261109000000_fair_suggestions.sql; callers should tolerate it failing until then. */
export const adminReach = (sb: Client, campusId: string | null = null) => call<AdminReach>(sb, 'admin_reach', { p_campus: campusId });

/** Staff: take down a banner photo (needs migration 20261112000000_profile_banner.sql). */
export const removeBanner = (sb: Client, userId: string, note: string) =>
  call<void>(sb, 'remove_banner', { p_user: userId, p_note: note });

/** Staff, from the verification queue: closes an under-18 account and rejects the request as "Under 18". */
export const closeUnderageAccount = (sb: Client, requestId: string, note?: string) =>
  call<{ ok: boolean }>(sb, 'close_underage_account', { p_request: requestId, p_note: note ?? null });

export const reviewVerification = (
  sb: Client,
  requestId: string,
  decision: 'approve' | 'reject' | 'reupload',
  reason?: string,
  note?: string,
) =>
  call<{ ok: boolean; status: string }>(sb, 'review_verification', {
    p_request: requestId,
    p_decision: decision,
    p_reason: reason ?? null,
    p_note: note ?? null,
  });

export const moderateReport = (
  sb: Client,
  reportId: string,
  action: 'dismiss' | 'warn' | 'suspend' | 'ban',
  note: string,
  days?: number,
  notifyReporter = true,
) =>
  call<{ ok: boolean; status: string }>(sb, 'moderate_report', {
    p_report: reportId,
    p_action: action,
    p_note: note,
    p_days: days ?? null,
    p_notify_reporter: notifyReporter,
  });

/** Assigns a report to a moderator (yourself when staffId is omitted) and moves it to "in review". */
export const assignReport = (sb: Client, reportId: string, staffId?: string) =>
  call<void>(sb, 'assign_report', { p_report: reportId, p_staff: staffId ?? null });

export const adminSafetyInsights = (sb: Client, days = 30, campusId: string | null = null) =>
  call<AdminSafetyInsights>(sb, 'admin_safety_insights', { p_days: days, p_campus: campusId });

export const adminSearchUsers = (
  sb: Client,
  opts: { query?: string; filter?: UserFilter; limit?: number; offset?: number; campusId?: string | null } = {},
) =>
  call<AdminUserRow[]>(sb, 'admin_search_users', {
    p_query: opts.query?.trim() || null,
    p_filter: opts.filter ?? 'all',
    p_limit: opts.limit ?? 50,
    p_offset: opts.offset ?? 0,
    p_campus: opts.campusId ?? null,
  });

export const adminUserDetail = (sb: Client, userId: string) =>
  call<AdminUserDetail | null>(sb, 'admin_user_detail', { p_user: userId });

/** note | warn | suspend | unsuspend | ban | unban. Ban and unban need an admin or safety lead. */
export const moderateUser = (
  sb: Client,
  userId: string,
  action: UserAction,
  note: string,
  opts: { days?: number; reportId?: string } = {},
) =>
  call<{ ok: boolean; action: UserAction; ends_at: string | null }>(sb, 'moderate_user', {
    p_user: userId,
    p_action: action,
    p_note: note,
    p_days: opts.days ?? null,
    p_report: opts.reportId ?? null,
  });

/** Hides a profile photo (status → rejected) and tells the student why. */
export const adminRemovePhoto = (sb: Client, photoId: string, note: string) =>
  call<void>(sb, 'remove_photo', { p_photo: photoId, p_note: note });

/** Hides someone from you (and you from them). Also ends any active match. They're never told. */
export const hideUser = (sb: Client, userId: string, label?: string) =>
  call<void>(sb, 'hide_user', { p_target: userId, p_label: label ?? null });
