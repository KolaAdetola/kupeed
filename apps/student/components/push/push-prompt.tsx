"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PUSH_MOMENT_EVENT,
  clearPushMoment,
  copy,
  installMomentPending,
  enablePush,
  pushPromptToShow,
  snoozePushPrompt,
  type PushPrompt,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";

const c = copy.notifications;
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
/** Wait a few seconds after the good moment, so it never lands on top of the confetti. */
const DELAY_MS = 4000;

/**
 * The soft question. It is never shown on page load: only a few seconds after a good moment (finishing setup, a first match),
 * and the browser's own permission prompt is only called when the student taps Turn on. "Not now" is remembered for 7 days.
 * On iPhone without the Home Screen app it shows nothing: the Add to Home Screen offer (components/install) covers that.
 */
export function PushPromptHost() {
  const [prompt, setPrompt] = useState<PushPrompt>(null);
  const [busy, setBusy] = useState(false);
  const { show, region } = useToast(3600);

  const check = useCallback(() => {
    if (!VAPID_PUBLIC_KEY) return;
    // The Add to Home Screen offer goes first; when it closes it fires the push moment again, so this asks after it.
    if (installMomentPending()) return;
    // On iPhone without the Home Screen app, the install guide (with its notifications note) is what helps, and the install
    // host offers it at the same moments: no second sheet here.
    pushPromptToShow().then((p) => setPrompt(p === "ios_install" ? null : p), () => {});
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
      {region}
    </>
  );
}
