"use client";

import { useCallback, useEffect, useState } from "react";
import { INSTALL_MOMENT_EVENT, PUSH_MOMENT_EVENT, setInstallSheetOpen, snoozeInstall, takeInstallMoment } from "@campus/shared";
import { InstallSheet } from "./install-guide";

/** A little after the good moment, so it never lands on the confetti. The notifications question waits until this one is done. */
const DELAY_MS = 2500;

/**
 * Offers Add to Home Screen by itself at most twice: once after finishing setup, and once after a first match if the app still
 * isn't installed. Never on page load without a moment, never once installed, and "Not now" waits 7 days. When it closes, the
 * notifications question (if one is waiting) gets its turn.
 */
export function InstallPromptHost() {
  const [open, setOpen] = useState(false);

  const check = useCallback(() => {
    if (takeInstallMoment()) {
      setInstallSheetOpen(true);
      setOpen(true);
    }
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, DELAY_MS);
    };
    later(); // a moment saved earlier (finishing setup, before landing here) is still waiting
    window.addEventListener(INSTALL_MOMENT_EVENT, later);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(INSTALL_MOMENT_EVENT, later);
    };
  }, [check]);

  if (!open) return null;
  const close = () => {
    setInstallSheetOpen(false);
    setOpen(false);
    window.dispatchEvent(new Event(PUSH_MOMENT_EVENT)); // now the notifications question may ask, a few seconds later
  };
  return <InstallSheet forPush onClose={close} onSnooze={() => snoozeInstall()} />;
}
