import { copy } from './copy';

/**
 * Turns whatever went wrong into words a student can act on.
 *  - A message written for people (the database raises these with codes P0001, P0002 and 28000) is shown as it is.
 *  - A dropped connection becomes "check your connection".
 *  - An expired session becomes "sign in again".
 *  - Anything else (a permission error, a bug, a raw server message) becomes a calm generic line, never the raw text.
 */
export function friendlyError(e: unknown, fallback: string = copy.errors.generic): string {
  const err = (e ?? {}) as { message?: unknown; code?: unknown; name?: unknown; hint?: unknown };
  const message = typeof err.message === 'string' ? err.message : '';
  const code = typeof err.code === 'string' ? err.code : '';

  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|timed out/i.test(message)) {
    return copy.errors.offline;
  }
  if (code === 'PGRST301' || code === '28000' || /jwt expired|invalid jwt|not signed in/i.test(message)) {
    return copy.errors.signedOut;
  }
  // A campus representative reaching for something only the safety team can do: the message says what to do instead.
  if (err.hint === 'rep_limit' && message) return message;
  if (code === '42501' || /permission denied|row-level security/i.test(message)) {
    return copy.errors.notAllowed;
  }
  if (err.hint === 'match_cap') return copy.errors.matchCap;
  if (err.hint === 'duplicate_photo') return copy.onboarding.photos.duplicate;
  if ((code === 'P0001' || code === 'P0002') && message) return message;
  return fallback;
}
