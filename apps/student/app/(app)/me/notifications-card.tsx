"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import {
  NOTIFICATION_KEYS,
  PushError,
  copy,
  disablePush,
  enablePush,
  getPushState,
  loadNotificationSettings,
  saveNotificationSetting,
  type NotificationKey,
  type NotificationSettings,
  type PushState,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, cx } from "@/components/ui";

const c = copy.notifications;
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/**
 * Turn notifications on for this device, and choose which kinds to get.
 * Asking for permission has to happen on a tap, which is why it's a button and
 * not something that pops up by itself.
 */
export function NotificationsCard({ userId }: { userId: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        setError(
          e.stage === "key"
            ? c.notConfigured
            : e.stage === "register"
              ? c.failedRegister
              : e.stage === "subscribe"
                ? c.failedSubscribe
                : c.failed,
        );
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

  async function toggle(key: NotificationKey) {
    if (!settings) return;
    const next = !settings[key];
    setSettings({ ...settings, [key]: next });
    setError(null);
    try {
      await saveNotificationSetting(getSupabase(), userId, key, next);
    } catch {
      setSettings(settings); // put it back
      setError(c.failed);
    }
  }

  const note = (text: string) => <p className="text-sm text-muted">{text}</p>;

  let body;
  if (state === null) {
    body = null;
  } else if (!VAPID_PUBLIC_KEY) {
    body = note(c.notConfigured);
  } else if (state === "needs_install") {
    body = note(c.needsInstall);
  } else if (state === "unsupported") {
    body = note(c.unsupported);
  } else if (state === "blocked") {
    body = note(c.blocked);
  } else if (state === "off") {
    body = (
      <Button onClick={turnOn} disabled={busy}>
        {busy ? c.enabling : c.enable}
      </Button>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-sm font-semibold text-mint-text">{c.on}</p>
        {settings && (
          <fieldset className="flex flex-col">
            <legend className="mb-1 text-xs font-bold tracking-wider text-muted uppercase">{c.kindsTitle}</legend>
            {NOTIFICATION_KEYS.map((key) => (
              <div key={key} className="flex min-h-14 items-center gap-3 border-b border-line last:border-b-0">
                <span className="flex flex-1 flex-col">
                  <span id={`${key}-label`} className="font-bold">
                    {c.kinds[key].label}
                  </span>
                  <span className="text-xs text-muted">{c.kinds[key].hint}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings[key]}
                  aria-labelledby={`${key}-label`}
                  onClick={() => toggle(key)}
                  className={cx("relative h-8 w-13 shrink-0 rounded-full transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']", settings[key] ? "bg-mint" : "bg-outline")}
                >
                  <span className={cx("absolute top-1 size-6 rounded-full bg-white transition-all", settings[key] ? "left-6" : "left-1")} />
                </button>
              </div>
            ))}
          </fieldset>
        )}
        <button type="button" onClick={turnOff} disabled={busy} className="self-start text-sm font-bold text-coral-text underline underline-offset-4">
          {c.disable}
        </button>
      </div>
    );
  }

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
      {body}
    </section>
  );
}
