"use client";

import { useEffect } from "react";
import { captureInstallPrompt, syncPush } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

/**
 * Registers /sw.js in production so the app is installable and works offline-ish.
 * (In development it's only registered when a student turns notifications on.)
 * Then, if they've already allowed notifications, keeps this device's push
 * subscription saved under whoever is signed in.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    captureInstallPrompt(); // keep Chrome's install prompt for our own "Install Kupeed" button
    if (!("serviceWorker" in navigator)) return;
    (async () => {
      if (process.env.NODE_ENV === "production") {
        await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
      }
      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) return;
      const sb = getSupabase();
      const { data } = await sb.auth.getSession(); // local read: no network round trip on every page
      if (data.session) await syncPush(sb, data.session.user.id, key).catch(() => {});
    })();
  }, []);
  return null;
}
