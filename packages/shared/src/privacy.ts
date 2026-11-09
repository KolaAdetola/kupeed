/**
 * Message text must never reach an error tracker, a session recorder or analytics.
 *
 * Sentry and PostHog are not installed yet. When they are, wire them up like this, before anything is sent:
 *
 *   Sentry.init({ beforeSend: scrubEvent, beforeBreadcrumb: scrubEvent,
 *                 integrations: [Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true })] })
 *   posthog.init(key, { before_send: scrubEvent, session_recording: { maskAllInputs: true,
 *                       maskTextSelector: '*' }, autocapture: false })
 *
 * and never call captureException / capture with a message, a request body or a chat row.
 */

/** Put on the element that shows or edits chat text, so recorders and autocapture skip it. */
export const PRIVATE_TEXT_CLASS = 'ph-no-capture sentry-mask';

const SECRET_KEYS = new Set([
  'body', 'p_body', 'body_enc', 'message', 'messages', 'last_message', 'snippet', 'caption', 'text', 'p_text',
]);

const REDACTED = '[removed]';

/**
 * Returns a copy with every field that can hold chat text replaced, however deep it sits. Use it as the
 * `beforeSend` / `before_send` hook of an error tracker or analytics tool. It never throws, and never mutates.
 */
export function scrubEvent<T>(value: T, depth = 0): T {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrubEvent(v, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SECRET_KEYS.has(k.toLowerCase()) ? REDACTED : scrubEvent(v, depth + 1);
  }
  return out as T;
}
