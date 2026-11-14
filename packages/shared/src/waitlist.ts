// The waitlist, as the landing page sees it. Kept free of imports so the page's JavaScript stays tiny.

/** The version of the sign-up consent text ("I'm 18 or older, and I'm happy for Kupeed to email me when it opens"). */
export const WAITLIST_CONSENT_VERSION = '1.0';

export const WAITLIST_YEARS = [
  { value: '100L', label: '100 level' },
  { value: '200L', label: '200 level' },
  { value: '300L', label: '300 level' },
  { value: '400L', label: '400 level' },
  { value: '500L', label: '500 level' },
  { value: 'PG', label: 'Postgraduate' },
] as const;
export type WaitlistYear = (typeof WAITLIST_YEARS)[number]['value'];

/** What the waitlist Edge Function can say back. Everything except `ok` is something a person can fix or retry. */
export type WaitlistError =
  | 'invalid_email'
  | 'invalid_year'
  | 'invalid_school'
  | 'not_18'
  | 'rate_limited'
  | 'bot_check'
  | 'unavailable';
/** `emails` is false while confirmation emails are paused: the sign-up is saved, nothing was sent. */
export type WaitlistResult = { ok: true; emails?: boolean } | { ok: false; error: WaitlistError };

/** One school in the form's list: the campus id, or 'other' with a typed name. */
export interface WaitlistSchool {
  id: string;
  short_name: string;
  name: string;
  status: string;
}
/** The longest "Other" school name the form accepts. */
export const WAITLIST_SCHOOL_MAX = 80;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** The same shape check the database makes, so the form can say so before sending anything. */
export const isValidEmail = (email: string) => email.length <= 254 && EMAIL.test(email.trim());

/** Where the Edge Function lives for a given Supabase project URL. */
export const waitlistEndpoint = (supabaseUrl: string) => `${supabaseUrl.replace(/\/$/, '')}/functions/v1/waitlist`;
