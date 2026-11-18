"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import {
  NOTIFICATION_KEYS,
  PushError,
  blockedHelpFor,
  copy,
  disablePush,
  enablePush,
  getPushState,
  loadNotificationSettings,
  saveNotificationSetting,
  sendTestNotification,
  type NotificationSettingKey,
  type NotificationSettings,
  type PushState,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { InstallSheet } from "@/components/install/install-guide";
import { ErrorNote, cx } from "@/components/ui";

const c = copy.notifications;
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

const timeInput =
  "h-12 rounded-input border-2 border-line bg-card px-3 text-base outline-none focus:border-indigo disabled:opacity-60 dark:focus:border-muted";

function Switch({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex min-h-14 items-center gap-3 border-b border-line last:border-b-0">
      <span className="flex flex-1 flex-col py-2">
        <span id={`${id}-label`} className="font-bold">
          {label}
        </span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        disabled={disabled}
        onClick={onChange}
        className={cx(
          "relative h-8 w-13 shrink-0 rounded-full transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] disabled:opacity-60",
          checked ? "bg-mint" : "bg-outline",
        )}
      >
        <span className={cx("absolute top-1 size-6 rounded-full bg-white transition-all", checked ? "left-6" : "left-1")} />
      </button>
    </div>
  );
}

/**
 * Notifications for this device: one master switch (turning on asks the browser, so it has to be a tap), a status line,
 * the kinds, quiet hours, message previews, and a test button. Message previews are off by default and only ever add the
 * other person's first name.
 */
export function NotificationsCard({ userId }: { userId: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    getPushState().then(setState, () => setState("unsupported"));
    loadNotificationSettings(getSupabase(), userId).then(setSettings, () => setSettings(null));
  }, [userId]);

  async function turnOn() {
    if (!VAPID_PUBLIC_KEY) return;
    setBusy(true);
    setError(null);
    try {
      setState(await enablePush(getSupabase(), userId, VAPID_PUBLIC_KEY));
    } catch (e) {
      console.error(e); // the real cause, for whoever is setting this up
      if (e instanceof PushError) {
        setError(e.stage === "key" ? c.notConfigured : e.stage === "register" ? c.failedRegister : e.stage === "subscribe" ? c.failedSubscribe : c.failed);
      } else {
        setError(c.failed);
      }
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setError(null);
    try {
      await disablePush(getSupabase(), userId);
      setState("off");
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  }

  async function change<K extends NotificationSettingKey>(key: K, value: NotificationSettings[K]) {
    if (!settings) return;
    const before = settings;
    setSettings({ ...settings, [key]: value });
    setError(null);
    try {
      await saveNotificationSetting(getSupabase(), userId, key, value);
    } catch {
      setSettings(before); // put it back
      setError(c.failed);
    }
  }

  async function test() {
    setBusy(true);
    setTestNote(null);
    setError(null);
    try {
      const r = await sendTestNotification(getSupabase());
      setTestNote(r === "sent" ? c.test.sent : r === "no_device" ? c.test.noDevice : r === "rate_limited" ? c.test.rateLimited : c.test.failed);
    } catch {
      setTestNote(c.test.failed);
    } finally {
      setBusy(false);
    }
  }

  const on = state === "on";
  let status: string | null = null;
  if (!VAPID_PUBLIC_KEY) status = c.notConfigured;
  else if (state === "on") status = c.on;
  else if (state === "blocked") status = c.blocked;
  else if (state === "needs_install") status = c.needsInstall;
  else if (state === "unsupported") status = c.unsupported;
  else if (state === "off") status = c.off;

  const canToggle = Boolean(VAPID_PUBLIC_KEY) && (state === "on" || state === "off");
  // The short status the student sees first: On, Off, Blocked, Add to Home Screen first.
  const pill = !VAPID_PUBLIC_KEY || state === null ? null : c.status[state];

  return (
    <section aria-labelledby="notifications-title" className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lilac text-indigo">
          <Bell aria-hidden className="size-5" />
        </span>
        <div className="flex flex-col">
          <h2 id="notifications-title" className="font-bold">
            {c.title}
          </h2>
          <p className="text-xs text-muted">{c.intro}</p>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {pill && (
        <p className="flex items-center gap-2 text-sm">
          <span className="font-semibold text-muted">{c.statusLabel}</span>
          <span
            className={cx(
              "rounded-full px-3 py-1 font-bold",
              state === "on" ? "bg-mint-tint text-ink-fixed" : state === "blocked" ? "bg-coral-tint text-ink-fixed" : state === "needs_install" ? "bg-sunny-tint text-ink-fixed" : "bg-sunk text-ink",
            )}
          >
            {pill}
          </span>
        </p>
      )}

      {state !== null && (
        <div className="flex flex-col gap-2">
          {canToggle ? (
            <Switch id="push-master" label={c.master} hint={status ?? undefined} checked={on} disabled={busy} onChange={on ? turnOff : turnOn} />
          ) : (
            status && state !== "blocked" && state !== "needs_install" && (
              <p role="status" className="text-sm font-semibold text-muted">
                {status}
              </p>
            )
          )}
          {state === "blocked" && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">{c.blockedSteps.intro}</p>
              <ol className="flex flex-col gap-1.5">
                {c.blockedSteps[blockedHelpFor()].map((step, i) => (
                  <li key={step} className="flex items-start gap-3 rounded-2xl bg-sunk px-3 py-2 text-sm font-semibold">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-coral text-xs font-bold text-ink-fixed">{i + 1}</span>
                    <span className="flex-1">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {state === "needs_install" && (
            <div className="flex flex-col gap-2">
              <p className="rounded-2xl bg-sunny-tint px-4 py-3 text-sm font-semibold text-ink-fixed">{copy.install.iosPush}</p>
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setInstalling(true)}
                className="flex min-h-12 items-center justify-center rounded-full bg-sunk px-5 font-bold ring-2 ring-outline"
              >
                {c.showInstall}
              </button>
            </div>
          )}
          {installing && <InstallSheet forPush onClose={() => setInstalling(false)} />}
        </div>
      )}

      {on && settings && (
        <>
          <fieldset className="flex flex-col">
            <legend className="mb-1 text-xs font-bold tracking-wider text-muted uppercase">{c.kindsTitle}</legend>
            {NOTIFICATION_KEYS.map((key) => (
              <Switch key={key} id={key} label={c.kinds[key].label} hint={c.kinds[key].hint} checked={settings[key]} onChange={() => change(key, !settings[key])} />
            ))}
          </fieldset>

          <fieldset className="flex flex-col">
            <legend className="mb-1 text-xs font-bold tracking-wider text-muted uppercase">{c.quiet.title}</legend>
            <Switch id="quiet" label={c.quiet.title} hint={c.quiet.hint} checked={settings.quiet_hours_enabled} onChange={() => change("quiet_hours_enabled", !settings.quiet_hours_enabled)} />
            {settings.quiet_hours_enabled && (
              <div className="flex flex-wrap items-center gap-4 py-3">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  {c.quiet.from}
                  <input type="time" value={settings.quiet_start} onChange={(e) => e.target.value && change("quiet_start", e.target.value)} className={timeInput} />
                </label>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  {c.quiet.to}
                  <input type="time" value={settings.quiet_end} onChange={(e) => e.target.value && change("quiet_end", e.target.value)} className={timeInput} />
                </label>
              </div>
            )}
          </fieldset>

          <Switch id="previews" label={c.previews.title} hint={c.previews.hint} checked={settings.show_message_previews} onChange={() => change("show_message_previews", !settings.show_message_previews)} />

          <div className="flex flex-col gap-2">
            <button type="button" onClick={test} disabled={busy} className="flex min-h-12 items-center justify-center rounded-full bg-sunk px-5 font-bold ring-2 ring-outline disabled:opacity-60">
              {busy ? c.test.sending : c.test.button}
            </button>
            {testNote && (
              <p role="status" className="text-sm font-semibold">
                {testNote}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
