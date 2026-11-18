/**
 * Add to Home Screen. Browser-only helpers (they read navigator and localStorage), safe to import anywhere.
 *
 *  - Android / desktop Chrome and Edge fire `beforeinstallprompt`: we keep it and an "Install Kupeed" button calls prompt().
 *  - iPhone has no install prompt: Safari users get a short illustrated guide (Share, Add to Home Screen, Add). In Chrome or
 *    any other iPhone browser (or an in-app browser like Instagram) they're told to open the app in Safari first.
 *  - Nothing is shown once the app runs installed (standalone).
 * Shown by itself at most twice: once after finishing setup, and once after a first match if still not installed. Always
 * available from Me → Install the app. "Not now" waits 7 days.
 */

export type InstallPlatform = 'ios_safari' | 'ios_other' | 'android' | 'desktop' | 'unknown';
export type InstallMoment = 'setup' | 'match';

/** The event Chrome hands us; not in TypeScript's DOM types. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const INSTALL_SNOOZE_DAYS = 7;
export const INSTALL_MOMENT_EVENT = 'kupeed:install-moment';
/** Fired when the install prompt becomes available, or when the app gets installed. */
export const INSTALL_CHANGE_EVENT = 'kupeed:install-change';

const SNOOZE_KEY = 'kupeed:install-snooze-until';
const MOMENT_KEY = 'kupeed:install-moment';
const DONE_KEY = (m: InstallMoment) => `kupeed:install-shown:${m}`;

function store<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback; // storage blocked (private mode): behave as if nothing was saved
  }
}

function isIos(ua: string, platform = '', touchPoints = 0): boolean {
  return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
}

/** Which install guide fits this browser. Pass a user agent to test; in the browser it reads navigator. */
export function installPlatform(ua?: string): InstallPlatform {
  if (ua === undefined && typeof navigator === 'undefined') return 'unknown';
  const agent = ua ?? navigator.userAgent;
  const ios = ua === undefined ? isIos(agent, navigator.platform, navigator.maxTouchPoints) : isIos(agent);
  if (ios) {
    // Other browsers and in-app browsers on iPhone can't add a web app to the Home Screen with push working: Safari can.
    const other = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|Twitter|LinkedInApp|Line\//.test(agent);
    return other || !/Safari\//.test(agent) ? 'ios_other' : 'ios_safari';
  }
  if (/Android/.test(agent)) return 'android';
  if (/Windows|Macintosh|Linux|CrOS/.test(agent)) return 'desktop';
  return 'unknown';
}

/** Running as an installed app (opened from the Home Screen or the app list). */
export function isInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// ---- The browser's install prompt ------------------------------------------------------

let deferred: BeforeInstallPromptEvent | null = null;
let listening = false;

/** Call once, early (the root layout does). Keeps Chrome's install prompt for our own button instead of its mini-infobar. */
export function captureInstallPrompt(): void {
  if (typeof window === 'undefined' || listening) return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT));
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    store(() => localStorage.setItem(SNOOZE_KEY, String(Number.MAX_SAFE_INTEGER)), undefined);
    window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT));
  });
}

/** True when an "Install Kupeed" button can open the browser's own install dialog. */
export function canPromptInstall(): boolean {
  return deferred !== null;
}

/** Must be called from a tap. 'accepted', 'dismissed', or 'unavailable' when the browser gave us no prompt. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = deferred;
  if (!e) return 'unavailable';
  deferred = null; // a prompt can only be used once
  await e.prompt();
  const { outcome } = await e.userChoice;
  window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT));
  return outcome;
}

// ---- When to offer it -----------------------------------------------------------------

/** A good moment: finishing setup, or a first match. Each kind is offered once, ever. */
export function markInstallMoment(moment: InstallMoment): void {
  if (typeof window === 'undefined' || isInstalled()) return;
  if (store(() => localStorage.getItem(DONE_KEY(moment)) === '1', false)) return;
  store(() => localStorage.setItem(MOMENT_KEY, moment), undefined);
  window.dispatchEvent(new Event(INSTALL_MOMENT_EVENT));
}

export function snoozeInstall(days: number = INSTALL_SNOOZE_DAYS): void {
  store(() => localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * 86_400_000)), undefined);
}

function installSnoozed(): boolean {
  return store(() => Date.now() < Number(localStorage.getItem(SNOOZE_KEY) ?? 0), false);
}

let sheetOpen = false;
/** The install host says when its sheet is open. */
export function setInstallSheetOpen(open: boolean): void {
  sheetOpen = open;
}

/**
 * Is the install offer waiting or on screen? The notifications question waits for it, so two sheets never stack; the install
 * host fires the push moment again when it closes.
 */
export function installMomentPending(): boolean {
  if (typeof window === 'undefined' || isInstalled()) return false;
  return sheetOpen || store(() => localStorage.getItem(MOMENT_KEY) !== null, false);
}

/**
 * Takes the waiting moment, if it should be shown now. Returns it (and marks it shown) or null. A moment that lands while
 * "Not now" is in force is dropped, not saved for later, so the guide never pops up out of nowhere on a later visit.
 */
export function takeInstallMoment(): InstallMoment | null {
  if (typeof window === 'undefined') return null;
  const moment = store(() => localStorage.getItem(MOMENT_KEY), null) as InstallMoment | null;
  if (!moment) return null;
  store(() => localStorage.removeItem(MOMENT_KEY), undefined);
  store(() => localStorage.setItem(DONE_KEY(moment), '1'), undefined);
  if (isInstalled() || installSnoozed()) return null;
  // Only where there is a way to install: a prompt, or a guide for iPhone or Android.
  const p = installPlatform();
  if (p === 'unknown' || (p === 'desktop' && !canPromptInstall())) return null;
  return moment;
}

// ---- Blocked notifications: how to undo it on this device -----------------------------

export type BlockedHelp = 'ios_installed' | 'android_installed' | 'android_browser' | 'desktop_chrome' | 'desktop_other';

/** Which "unblock notifications" steps fit this device. */
export function blockedHelpFor(ua?: string, installed?: boolean): BlockedHelp {
  const agent = ua ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const inApp = installed ?? isInstalled();
  const p = installPlatform(agent);
  if (p === 'ios_safari' || p === 'ios_other') return 'ios_installed'; // push only exists for the installed app on iPhone
  if (p === 'android') return inApp ? 'android_installed' : 'android_browser';
  return /Chrome\/|Edg\//.test(agent) && !/OPR\//.test(agent) ? 'desktop_chrome' : 'desktop_other';
}
