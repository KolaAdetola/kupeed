"use client";

import { useState } from "react";
import { ChevronRight, Smartphone } from "lucide-react";
import { copy } from "@campus/shared";
import { InstallSheet, useInstallState } from "./install-guide";

/** Me → "Install the app". Always there until the app runs installed; opening it by hand never sets the 7-day wait. */
export function InstallRow({ className }: { className: string }) {
  const state = useInstallState();
  const [open, setOpen] = useState(false);
  if (!state || state.installed) return null;
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={`${className} w-full text-left`}>
        <Smartphone aria-hidden className="size-5 text-indigo dark:text-ink" />
        <span className="flex flex-1 flex-col">
          <span className="font-bold">{copy.install.row}</span>
          <span className="text-xs text-muted">{copy.install.rowHint}</span>
        </span>
        <ChevronRight aria-hidden className="size-5 text-muted" />
      </button>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </>
  );
}
