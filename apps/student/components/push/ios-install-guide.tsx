"use client";

import { Plus, Share } from "lucide-react";
import { copy } from "@campus/shared";

const c = copy.notifications.ios;

/** Step by step: Share, then Add to Home Screen, then open from the Home Screen. iPhone only allows push for an installed app. */
export function IosInstallGuide() {
  const icons = [<Share key="s" aria-hidden className="size-4" />, <Plus key="p" aria-hidden className="size-4" />, null];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">{c.body}</p>
      <ol className="flex flex-col gap-2">
        {c.steps.map((step, i) => (
          <li key={step} className="flex items-center gap-3 rounded-2xl bg-sunk p-3 text-sm font-semibold">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-coral font-bold text-ink-fixed">{i + 1}</span>
            <span className="flex-1">{step}</span>
            {icons[i]}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">{c.needsIos}</p>
    </div>
  );
}
