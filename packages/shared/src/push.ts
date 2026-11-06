import type { SupabaseClient } from '@supabase/supabase-js';
import { RpcError } from './rpc';

/**
 * Browser side of web push: ask permission, subscribe, and remember the
 * subscription so the server can reach this device. Sending happens in the
 * `send-push` Edge Function (supabase/functions/send-push).
 *
 * A subscription is stored as JSON in push_tokens.token (it holds the endpoint
 * and the two keys the server needs to encrypt a message for this browser).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>;

export type NotificationKey =
  | 'notify_daily_drop'
  | 'notify_new_match'
  | 'notify_messages'
  | 'notify_announcements';
export type NotificationSettings = Record<NotificationKey, boolean>;
export const NOTIFICATION_KEYS: NotificationKey[] = [
  'notify_daily_drop',
  'notify_new_match',
  'notify_messages',
  'notify_announcements',
];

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
function isIosNotInstalled(): boolean {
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

async function saveSubscription(sb: Client, userId: string, sub: PushSubscription) {
  const { error } = await sb.from('push_tokens').upsert(
    {
      user_id: userId,
      token: JSON.stringify(sub.toJSON()),
      platform: 'web',
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'token' },
  );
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
    await saveSubscription(sb, userId, sub);
  } catch (e) {
    throw new PushError('save', e);
  }
  return 'on';
}

/** Removes this device from the server and from the browser. */
export async function disablePush(sb: Client, userId: string): Promise<void> {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const { error } = await sb
    .from('push_tokens')
    .delete()
    .eq('user_id', userId)
    .eq('token', JSON.stringify(sub.toJSON()));
  fail(error);
  await sub.unsubscribe();
}

const SYNC_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * Keeps the server's copy fresh. Browsers sometimes drop or rotate a subscription,
 * and a student who signs in again on the same phone needs it re-saved under their
 * own account. Quiet: does nothing unless they already allowed notifications, and
 * writes at most once a day per account (unless the subscription went missing).
 */
export async function syncPush(sb: Client, userId: string, vapidPublicKey: string): Promise<void> {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) return;

  const syncedKey = `push-synced:${userId}`;
  let recent = false;
  try {
    recent = Date.now() - Number(localStorage.getItem(syncedKey) ?? 0) < SYNC_EVERY_MS;
  } catch {
    /* storage can be blocked: just sync */
  }
  if (recent && (await reg.pushManager.getSubscription())) return;

  await saveSubscription(sb, userId, await subscribe(reg, vapidPublicKey));
  try {
    localStorage.setItem(syncedKey, String(Date.now()));
  } catch {
    /* ignore */
  }
}

// ---- Which kinds of notification ----------------------------------------------

export async function loadNotificationSettings(sb: Client, userId: string): Promise<NotificationSettings> {
  const { data, error } = await sb
    .from('user_settings')
    .select(NOTIFICATION_KEYS.join(', '))
    .eq('user_id', userId)
    .single();
  fail(error);
  return data as unknown as NotificationSettings;
}

export async function saveNotificationSetting(sb: Client, userId: string, key: NotificationKey, value: boolean) {
  const { error } = await sb.from('user_settings').update({ [key]: value }).eq('user_id', userId);
  fail(error);
}
