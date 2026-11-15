"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PUSH_MOMENT_EVENT,
  clearPushMoment,
  copy,
  enablePush,
  pushPromptToShow,
  snoozePushPrompt,
  type PushPrompt,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import { IosInstallGuide } from "./ios-install-guide";

const c = copy.notifications;
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
/** Wait a few seconds after the good moment, so it never lands on top of the confetti. */
const DELAY_MS = 4000;

/**
 * The soft question. It is never shown on page load: only a few seconds after a good moment (finishing setup, a first match),
 * and the browser's own permission prompt is only called when the student taps Turn on. "Not now" is remembered for 7 days.
 * On iPhone in Safari it shows the Add to Home Screen guide instead, because push only works for an installed app.
 */
export function PushPromptHost() {
  const [prompt, setPrompt] = useState<PushPrompt>(null);
  const [busy, setBusy] = useState(false);
  const { show, region } = useToast(3600);

  const check = useCallback(() => {
    if (!VAPID_PUBLIC_KEY) return;
    pushPromptToShow().then(setPrompt, () => {});
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, DELAY_MS);
    };
    later(); // a moment saved earlier (finishing setup) is still waiting
    window.addEventListener(PUSH_MOMENT_EVENT, later);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(PUSH_MOMENT_EVENT, later);
    };
  }, [check]);

  async function turnOn() {
    if (!VAPID_PUBLIC_KEY) return;
    setBusy(true);
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getUser();
      if (!data.user) return;
      const state = await enablePush(sb, data.user.id, VAPID_PUBLIC_KEY);
      clearPushMoment();
      // Denied: don't ask again (the settings screen explains how to undo it). Dismissed: ask again after a week.
      if (state === "blocked") show(c.prompt.denied);
      else if (state === "on") show(c.prompt.on);
      else snoozePushPrompt();
    } catch {
      snoozePushPrompt();
    } finally {
      setBusy(false);
      setPrompt(null);
    }
  }

  function notNow() {
    snoozePushPrompt();
    setPrompt(null);
  }

  return (
    <>
      {prompt === "ask" && (
        <BottomSheet title={c.prompt.title} onClose={notNow}>
          <div className="flex flex-col gap-4 pb-2">
            <p className="text-muted">{c.prompt.body}</p>
            <Button onClick={turnOn} disabled={busy}>
              {busy ? c.enabling : c.prompt.turnOn}
            </Button>
            <Button variant="ghost" onClick={notNow} disabled={busy}>
              {c.prompt.notNow}
            </Button>
          </div>
        </BottomSheet>
      )}
      {prompt === "ios_install" && (
        <BottomSheet title={c.ios.title} onClose={notNow}>
          <div className="flex flex-col gap-4 pb-2">
            <IosInstallGuide />
            <Button onClick={notNow}>{c.ios.gotIt}</Button>
          </div>
        </BottomSheet>
      )}
      {region}
    </>
  );
}
