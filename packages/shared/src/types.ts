/**
 * Shapes returned by the database RPCs (see supabase/migrations).
 * Replace/extend with generated types once the project is linked:
 *   pnpm db:types   → packages/shared/src/database.types.ts
 */

export type VerificationStatus =
  | 'unverified'
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'reupload_requested';
export type VerificationMethod = 'school_email' | 'student_id' | 'invite';
export type AccountStatus = 'active' | 'suspended' | 'banned';
export type Intent = 'relationship' | 'getting_to_know' | 'friendship_first';
export type Gender = 'woman' | 'man';
export type YearLevel = '100L' | '200L' | '300L' | '400L' | '500L' | 'PG';
export type Decision = 'interested' | 'pass';
export type ReportSource = 'profile' | 'chat';
export type ReportStatus = 'open' | 'in_review' | 'resolved' | 'dismissed';
export type Severity = 'low' | 'medium' | 'high';
/** campus_rep: a campus representative, a limited admin for one school (see the multi-campus migrations). */
export type StaffRole = 'admin' | 'safety_lead' | 'moderator' | 'verifier' | 'campus_rep';

export interface Photo {
  path: string;
  thumb: string | null;
  w: number | null;
  h: number | null;
}

export type BannerTheme = 'campus_doodles' | 'night_sky' | 'sunset_grass' | 'sticker_wall';
export const BANNER_THEMES: BannerTheme[] = ['campus_doodles', 'night_sky', 'sunset_grass', 'sticker_wall'];
export const DEFAULT_BANNER: Banner = { kind: 'theme', value: 'campus_doodles' };
/** A theme name, or for kind 'photo' the storage path of the student's own banner photo. */
export interface Banner {
  kind: 'theme' | 'photo';
  value: string;
}

export interface ProfileCard {
  user_id: string;
  first_name: string;
  /** Null when the student turned off "Show my age on my profile". */
  age: number | null;
  course: string | null;
  year_level: YearLevel | null; // null when hidden by the owner
  hall: string | null; // null unless the owner shows it
  intent: Intent;
  verified: boolean;
  /** Full profiles only; absent on the slim cards used in lists. */
  banner?: Banner | null;
  photos: Photo[];
  interests: { slug: string; label: string; shared: boolean }[] | null;
  prompts: { question: string; answer: string }[] | null;
}

export interface FeedCard {
  suggestion_id: string;
  rank: number;
  /** shared_answer: at most ONE questionnaire answer you both picked (migration 20261206000000_vibe_questions.sql). */
  reasons: { shared_interests: number; same_intent: boolean; same_course: boolean; shared_answer?: { question: string; answer: string } };
  profile: ProfileCard;
}

/** Why a feed came back empty: the next batch isn't due yet, today's cap is reached, or nobody new is available. */
export type FeedEmptyReason = 'refill_wait' | 'daily_max' | 'pool_empty';

export type DailyFeed =
  | {
      state: 'ready' | 'caught_up';
      for_date: string;
      /** The size of the current batch (the progress bar), and how many of it are left. */
      total: number;
      remaining: number;
      cards: FeedCard[];
      batch_no?: number;
      /** Only when caught_up. next_batch_at is when the next batch unlocks (start of tomorrow when come_back_tomorrow). */
      reason?: FeedEmptyReason | null;
      next_batch_at?: string | null;
      come_back_tomorrow?: boolean;
      /** A photo is waiting for review and none is approved yet: picks yes, shown to others no. */
      photo_pending?: boolean;
    }
  /** No photo at all while require_photo_to_browse is on: no picks until they add one (20261211000000_photo_gate.sql). */
  | { state: 'locked'; locked: true; reason: 'no_photo'; cards: [] }
  | { state: 'not_eligible'; verification_status: VerificationStatus; cards: [] }
  /** In an active couple: no feed, and Today sends them to Us. */
  | { state: 'in_couple'; cards: [] };

export interface DecisionResult {
  matched: boolean;
  match_id: string | null;
  other: ProfileCard | null;
}

export interface MatchSummary {
  match_id: string;
  created_at: string;
  last_message_at: string | null;
  is_new: boolean;
  other: ProfileCard;
  last_message: {
    kind: 'text' | 'sticker' | 'starter' | 'meetup' | 'game_invite' | 'game_result' | 'couple_request';
    body: string | null;
    sticker: string | null;
    from_me: boolean;
    created_at: string;
  } | null;
  unread: number;
}

/** A match that ended (unmatched, blocked by you, expired…) but that you can still read. No message preview on purpose. */
export interface PastChat {
  match_id: string;
  ended_at: string;
  last_message_at: string | null;
  other: ProfileCard;
}

/** What the chat screen opens: an active chat, or a read-only past chat. */
export interface ChatInfo {
  match_id: string;
  ended: boolean;
  ended_at: string | null;
  other: ProfileCard;
}

export interface MyVerification {
  status: VerificationStatus;
  method: VerificationMethod | null;
  verified_at: string | null;
  latest_request: {
    status: 'pending' | 'approved' | 'rejected' | 'reupload_requested';
    reject_reason: string | null;
    submitted_at: string;
    reviewed_at: string | null;
  } | null;
  review_target_hours: number;
  /** False while student-ID upload is switched off (invite codes verify instead). */
  id_upload_enabled?: boolean;
  campus?: { short_name: string; name: string; status: string } | null;
}

export type OnboardingResult =
  | { ok: true; verification_status: VerificationStatus }
  | { ok: false; missing: string[] };

export interface ReportResult {
  report_id: string;
  ref: number;
  blocked: boolean;
}

/** get_daily_question(): aggregate only. `results` are whole percentages per option, or null until you've answered and enough students have. */
export interface DailyQuestion {
  id: string;
  question: string;
  options: string[];
  my_option: number | null;
  results: number[] | null;
  /** How many students answered. Only present once the results are. */
  answered?: number | null;
}

// ---- Admin ---------------------------------------------------------------

export interface AdminOverview {
  verified_users: number;
  verified_last_7d: number;
  pending_verifications: number;
  pending_over_sla: number;
  reports_24h: number;
  open_reports: number;
  high_open: number;
  high_unassigned: number;
  oldest_high_unassigned_at: string | null;
  repeat_offenders: number;
  active_chats_7d: number;
  matches_per_day: number;
  signups_series: { date: string; signups: number; verified: number }[];
  reports_weekly: { week: string; high: number; medium: number; low: number }[];
}

/** admin_reach(): how widely students are being shown. Never contains likes or passes. */
export interface StuckUser {
  user_id: string;
  first_name: string | null;
  course: string | null;
  year_level: YearLevel | null;
  days_waiting: number;
  impressions_7d: number;
  photos: number;
  prompts: number;
  stickers: number;
}

export interface AdminReach {
  cohort_size: number;
  no_match_14d_pct: number | null;
  median_impressions_7d: number | null;
  unseen_7d: number;
  stuck_users: StuckUser[];
}

/** get_age_rules(): the limits the birthday picker uses. */
export interface AgeRules {
  min_age: number;
  max_age: number;
}

export interface VerificationQueueItem {
  id: string;
  user_id: string;
  method: VerificationMethod;
  id_image_path: string | null;
  created_at: string;
  profile: {
    first_name: string | null;
    year_level: YearLevel | null;
    course: { name: string } | null;
  } | null;
}

export type UserFilter = 'all' | 'has_reports' | 'suspended' | 'banned' | 'unverified' | 'pending';
export type UserAction = 'note' | 'warn' | 'suspend' | 'unsuspend' | 'ban' | 'unban';

/** One row of admin_search_users(). Contains email addresses, so staff screens only. */
export interface AdminUserRow {
  user_id: string;
  first_name: string | null;
  course: string | null;
  year_level: YearLevel | null;
  verification_status: VerificationStatus;
  account_status: AccountStatus;
  suspended_until: string | null;
  reports: number;
  email: string | null;
  school_email: string | null;
  joined_at: string;
  last_active_at: string | null;
  /** Their @handle (without the @), if they have one. */
  handle?: string | null;
  /** The short name of the student's campus. */
  campus?: string | null;
}

/** admin_user_detail(). `profile` is the student's own card plus staff-only fields. */
export interface AdminUserDetail {
  profile: {
    user_id: string;
    first_name: string | null;
    age: number | null;
    course: string | null;
    intent: Intent | null;
    verified: boolean;
    interests: { slug: string; label: string }[] | null;
    prompts: { question: string; answer: string }[] | null;
    verification_status: VerificationStatus;
    verification_method: VerificationMethod | null;
    account_status: AccountStatus;
    suspended_until: string | null;
    is_paused: boolean;
    joined_at: string;
    last_active_at: string | null;
    school_email: string | null;
    hall: string | null;
    handle?: string | null;
    banner?: Banner | null;
  };
  activity_30d: {
    matches: number;
    chats_active: number;
    reports_received: number;
    reports_filed: number;
    times_blocked: number;
  };
  moderation_history: {
    action: string;
    by: string | null;
    note: string;
    ends_at: string | null;
    report_ref: number | null;
    at: string;
  }[];
  reports: {
    id: string;
    ref: number;
    reason: string;
    severity: Severity;
    status: ReportStatus;
    resolution: string | null;
    at: string;
  }[];
  verification_requests: {
    id: string;
    method: VerificationMethod;
    status: 'pending' | 'approved' | 'rejected' | 'reupload_requested';
    reject_reason: string | null;
    submitted_at: string;
    reviewed_at: string | null;
  }[];
}

/** admin_safety_insights(): response times, report reasons and repeat offenders. */
export interface AdminSafetyInsights {
  median_first_response_hours: number | null;
  resolved_within_24h_pct: number | null;
  reports_per_100_active: number | null;
  reasons: { category: string; count: number; pct: number | null; prev_pct: number | null }[];
  /** Always the last 8 weeks, whatever period is chosen. */
  response_weekly: { week: string; median_hours: number | null }[];
  /** Always the last 30 days: the database view fixes the window. */
  repeat_offenders: {
    user_id: string;
    first_name: string | null;
    course: string | null;
    year_level: YearLevel | null;
    reports_30d: number;
    top_reason: string | null;
    account_status: AccountStatus;
    last_action: { action: string; at: string } | null;
  }[];
}

/** One row in Activity: the minimal card. No age, no handle unless you found them by it, nothing about their side. */
export interface ActivityPerson {
  user_id: string;
  first_name: string;
  course: string | null;
  year_level: string | null;
  photo: { path: string; thumb: string | null } | null;
  /** When you did it. */
  at: string;
}
export interface ActivityRequest extends ActivityPerson {
  request_id: string;
  handle: string | null;
}
export interface MyActivity {
  interested: ActivityPerson[];
  requests: ActivityRequest[];
}
