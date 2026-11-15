import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

/**
 * Browser side of web push: ask permission, subscribe, and remember the
 * subscription so the server can reach this device. Sending happens in the
 * `send-push` Edge Function (supabase/functions/send-push).
 *
 * A subscription (the endpoint and the two keys the server needs to encrypt a
 * message for this browser) is saved and removed only through the
 * register_push_subscription / remove_push_subscription RPCs. A device that is
 * saved under someone else moves to whoever is signed in now.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

/** The on/off switches per kind. notify_announcements is "Updates and safety" (verification, report results, safety notes). */
export type NotificationKey =
  | 'notify_daily_drop'
  | 'notify_new_match'
  | 'notify_messages'
  | 'notify_connections'
  | 'notify_announcements';
export const NOTIFICATION_KEYS: NotificationKey[] = [
  'notify_daily_drop',
  'notify_new_match',
  'notify_messages',
  'notify_connections',
  'notify_announcements',
];

/** Everything on the Notifications screen that is saved per student. Quiet hours are Lagos time, "HH:MM". */
export interface NotificationSettings extends Record<NotificationKey, boolean> {
  quiet_hours_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  /** Off by default. On: the other person's first name may appear in a notification, never what they wrote. */
  show_message_previews: boolean;
}
export type NotificationSettingKey = keyof NotificationSettings;
export const DEFAULT_QUIET = { start: '23:00', end: '07:00' } as const;

/**
 * - unsupported:   this browser can't do push at all
 * - needs_install: iPhone/iPad only allow push for apps added to the Home Screen
 * - blocked:       the student said no (only browser settings can undo that)
 * - off:           possible, just not turned on yet
 * - on:            this device is subscribed
 */
export type PushState = 'unsupported' | 'needs_install' | 'blocked' | 'off' | 'on';

/** Which step of turning notifications on went wrong, so the screen can say something useful. */
export type PushFailureStage = 'key' | 'register' | 'subscribe' | 'save';

export class PushError extends Error {
  constructor(
    public stage: PushFailureStage,
    public detail?: unknown,
  ) {
    super(`Push setup failed at "${stage}": ${detail instanceof Error ? detail.message : String(detail ?? '')}`);
    this.name = 'PushError';
  }
}

function fail(error: { message: string; code?: string; hint?: string | null } | null): void {
  if (error) throw new RpcError(error.message, error.code, error.hint ?? undefined);
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  );
}

/** iOS only delivers web push to apps that were added to the Home Screen. */
export function isIosNotInstalled(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

export async function getPushState(): Promise<PushState> {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIosNotInstalled()) return 'needs_install';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

async function ensureRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  return navigator.serviceWorker.ready;
}

/** Subscribes this browser (reusing an existing subscription when it was made with the same key). */
async function subscribe(reg: ServiceWorkerRegistration, vapidPublicKey: string): Promise<PushSubscription> {
  const key = keyBytes(vapidPublicKey);
  let sub = await reg.pushManager.getSubscription();
  // If the server key was rotated, the old subscription is useless: replace it.
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  return sub ?? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** A short label for this device, for the list of devices (never shown to other people). */
function deviceLabel(): string {
  const ua = navigator.userAgent;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${os} ${browser}${standalone ? ' (installed)' : ''}`;
}

async function saveSubscription(sb: Client, sub: PushSubscription) {
  const json = sub.toJSON();
  const { error } = await sb.rpc('register_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_user_agent: deviceLabel(),
  });
  fail(error);
}

/**
 * Must be called from a tap or click: browsers refuse to show the permission
 * prompt otherwise. Returns the state afterwards.
 */
export async function enablePush(sb: Client, userId: string, vapidPublicKey: string): Promise<PushState> {
  // Check the key first, so a bad setting fails clearly and doesn't pop a permission prompt for nothing.
  // A VAPID public key is an uncompressed P-256 point: 65 bytes starting with 0x04.
  try {
    const bytes = keyBytes(vapidPublicKey.trim());
    if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('Not a VAPID public key (expected 87 characters starting with "B")');
  } catch (e) {
    throw new PushError('key', e);
  }

  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'blocked';
  if (permission !== 'granted') return 'off'; // dismissed the prompt: they can try again

  let reg: ServiceWorkerRegistration;
  try {
    reg = await ensureRegistration();
  } catch (e) {
    throw new PushError('register', e);
  }
  let sub: PushSubscription;
  try {
    sub = await subscribe(reg, vapidPublicKey.trim());
  } catch (e) {
    throw new PushError('subscribe', e);
  }
  try {
    await saveSubscription(sb, sub);
  } catch (e) {
    throw new PushError('save', e);
  }
  return 'on';
}

/** Removes this device from the server and from the browser. Called on sign-out too, so the next person on this phone starts clean. */
export async function disablePush(sb: Client, userId?: string): Promise<void> {
  void userId;
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const { error } = await sb.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
  fail(error);
  await sub.unsubscribe();
}

const synced = new Set<string>();

/**
 * Keeps the server's copy fresh, on every app open (once per page load) when notifications are already allowed: browsers
 * sometimes change a subscription's address, and a student who signs in on a phone that was used by someone else must have
 * it saved under their own account. Quiet: does nothing unless they already allowed notifications.
 */
export async function syncPush(sb: Client, userId: string, vapidPublicKey: string): Promise<void> {
  if (!pushSupported() || Notification.permission !== 'granted' || synced.has(userId)) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) return;
  synced.add(userId);
  try {
    await saveSubscription(sb, await subscribe(reg, vapidPublicKey));
  } catch (e) {
    synced.delete(userId); // try again on the next open
    throw e;
  }
}

// ---- Asking nicely -------------------------------------------------------------
// Never on page load. A soft in-app question comes first, only after a good moment (finishing setup, a first match), and the
// browser's own permission prompt is only called when the student taps "Turn on". "Not now" is remembered for 7 days.

const SNOOZE_KEY = 'kupeed:push-snooze-until';
const MOMENT_KEY = 'kupeed:push-moment';
export const PUSH_SNOOZE_DAYS = 7;
export const PUSH_MOMENT_EVENT = 'kupeed:push-moment';

function store<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback; // storage can be blocked: behave as if nothing was saved
  }
}

/** A good moment to ask: call after finishing setup or a first match. The prompt appears a few seconds later if it is still wanted. */
export function markPushMoment(): void {
  if (typeof window === 'undefined') return;
  store(() => localStorage.setItem(MOMENT_KEY, '1'), undefined);
  window.dispatchEvent(new Event(PUSH_MOMENT_EVENT));
}

export function clearPushMoment(): void {
  store(() => localStorage.removeItem(MOMENT_KEY), undefined);
}

export function snoozePushPrompt(days: number = PUSH_SNOOZE_DAYS): void {
  store(() => localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * 86_400_000)), undefined);
  clearPushMoment();
}

/**
 * What to show now, if anything: 'ask' (the soft prompt), 'ios_install' (the Add to Home Screen guide: iPhone only allows
 * push for an installed app) or null. Null when there was no good moment, when they said "Not now" within 7 days, when
 * notifications are already on, blocked (the settings screen explains how to undo that) or not possible.
 */
export type PushPrompt = 'ask' | 'ios_install' | null;
export async function pushPromptToShow(): Promise<PushPrompt> {
  if (typeof window === 'undefined') return null;
  if (!store(() => localStorage.getItem(MOMENT_KEY) === '1', false)) return null;
  if (store(() => Date.now() < Number(localStorage.getItem(SNOOZE_KEY) ?? 0), false)) return null;
  const state = await getPushState();
  return state === 'off' ? 'ask' : state === 'needs_install' ? 'ios_install' : null;
}

// ---- Test notification ------------------------------------------------------------

export type PushTestResult = 'sent' | 'no_device' | 'rate_limited' | 'failed';

/** Asks the send-push function to send a test to this student's own devices (ignores toggles and quiet hours). */
export async function sendTestNotification(sb: Client): Promise<PushTestResult> {
  const { data, error } = await sb.functions.invoke('send-push', { body: { action: 'test' } });
  if (error) {
    const res = (error as { context?: Response }).context;
    if (res && typeof res.json === 'function') {
      const body = await res.json().catch(() => null);
      if (body?.reason === 'rate_limited') return 'rate_limited';
    }
    return 'failed';
  }
  if (data?.ok) return 'sent';
  return data?.reason === 'no_device' ? 'no_device' : 'failed';
}

// ---- Which kinds of notification ----------------------------------------------

const SETTING_COLUMNS = [...NOTIFICATION_KEYS, 'quiet_hours_enabled', 'quiet_start', 'quiet_end', 'show_message_previews'];

export async function loadNotificationSettings(sb: Client, userId: string): Promise<NotificationSettings> {
  const { data, error } = await sb.from('user_settings').select(SETTING_COLUMNS.join(', ')).eq('user_id', userId).single();
  fail(error);
  const row = data as unknown as NotificationSettings;
  return { ...row, quiet_start: String(row.quiet_start).slice(0, 5), quiet_end: String(row.quiet_end).slice(0, 5) };
}

export async function saveNotificationSetting<K extends NotificationSettingKey>(
  sb: Client,
  userId: string,
  key: K,
  value: NotificationSettings[K],
) {
  const { error } = await sb.from('user_settings').update({ [key]: value }).eq('user_id', userId);
  fail(error);
}
