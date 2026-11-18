"use client";

import { useEffect, useState } from "react";
import {
  INSTALL_CHANGE_EVENT,
  canPromptInstall,
  copy,
  installPlatform,
  isInstalled,
  promptInstall,
  type InstallPlatform,
} from "@campus/shared";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button } from "@/components/ui";

const c = copy.install;

/** What this browser can do, read after mount (it depends on navigator) and kept fresh when Chrome hands us its prompt. */
export function useInstallState() {
  const [state, setState] = useState<{ platform: InstallPlatform; installed: boolean; canPrompt: boolean } | null>(null);
  useEffect(() => {
    const read = () => setState({ platform: installPlatform(), installed: isInstalled(), canPrompt: canPromptInstall() });
    read();
    window.addEventListener(INSTALL_CHANGE_EVENT, read);
    return () => window.removeEventListener(INSTALL_CHANGE_EVENT, read);
  }, []);
  return state;
}

// ---- iPhone illustrations (inline SVG, drawn in currentColor so they follow the theme) ----------

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={c.shareIcon}>
      <path d="M12 3v12" />
      <path d="M8 7l4-4 4 4" />
      <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" />
    </svg>
  );
}

function AddToHomeRow() {
  return (
    <span className="flex w-full items-center justify-between gap-3 rounded-xl bg-card px-3 py-2 text-sm font-semibold shadow-soft">
      {c.art.addToHome}
      <svg viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" role="img" aria-label={c.addIcon}>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M12 8.5v7M8.5 12h7" />
      </svg>
    </span>
  );
}

function AddButton() {
  return (
    <span aria-hidden className="rounded-full bg-card px-4 py-1.5 text-sm font-bold text-indigo shadow-soft dark:text-ink">
      {c.art.add}
    </span>
  );
}

/** One numbered step. `art` sits at the end of the row; `artBelow` (for wide drawings) goes under the words instead. */
function Step({ n, title, hint, art, artBelow }: { n: number; title: string; hint?: string; art?: React.ReactNode; artBelow?: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 rounded-2xl bg-sunk p-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-coral font-bold text-ink-fixed">{n}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-bold">{title}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
        {artBelow && <span className="mt-1.5 flex text-indigo dark:text-ink">{artBelow}</span>}
      </span>
      {art && <span className="flex shrink-0 self-center text-indigo dark:text-ink">{art}</span>}
    </li>
  );
}

/** The steps for this platform. `forPush` adds the iPhone note that notifications need the Home Screen app. */
export function InstallSteps({ platform, forPush = false }: { platform: InstallPlatform; forPush?: boolean }) {
  const [copied, setCopied] = useState(false);
  if (platform === "ios_safari") {
    const art = [<ShareIcon key="s" />, <AddToHomeRow key="a" />, <AddButton key="b" />];
    return (
      <div className="flex flex-col gap-3">
        {forPush && <p className="rounded-2xl bg-sunny-tint px-4 py-3 text-sm font-semibold text-ink-fixed">{c.iosPush}</p>}
        <ol className="flex flex-col gap-2">
          {c.iosSteps.map((s, i) => (
            <Step key={s.title} n={i + 1} title={s.title} hint={s.hint} art={i === 1 ? undefined : art[i]} artBelow={i === 1 ? art[i] : undefined} />
          ))}
        </ol>
      </div>
    );
  }
  if (platform === "ios_other") {
    const host = typeof window === "undefined" ? "" : window.location.host;
    return (
      <div className="flex flex-col gap-3">
        {forPush && <p className="rounded-2xl bg-sunny-tint px-4 py-3 text-sm font-semibold text-ink-fixed">{c.iosPush}</p>}
        <p className="font-bold">{c.iosOther.title}</p>
        <p className="text-sm text-muted">{c.iosOther.body}</p>
        <ol className="flex flex-col gap-2">
          {c.iosOther.steps(host).map((s, i) => (
            <Step key={s} n={i + 1} title={s} />
          ))}
        </ol>
        <Button
          variant="ghost"
          onClick={() => {
            navigator.clipboard?.writeText(window.location.origin).then(() => setCopied(true), () => {});
          }}
        >
          {c.iosOther.copy}
        </Button>
        <p role="status" className="text-center text-sm font-semibold">
          {copied ? c.iosOther.copied : ""}
        </p>
      </div>
    );
  }
  const steps = platform === "android" ? c.androidSteps : c.desktopSteps;
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((s, i) => (
        <Step key={s} n={i + 1} title={s} />
      ))}
    </ol>
  );
}

/**
 * The install sheet. With Chrome's prompt in hand it's one "Install Kupeed" button; otherwise the steps for this phone.
 * "Not now" (or closing it) calls onSnooze; the caller decides whether that waits 7 days (it does for the automatic offers).
 */
export function InstallSheet({ onClose, onSnooze, forPush = false }: { onClose: () => void; onSnooze?: () => void; forPush?: boolean }) {
  const state = useInstallState();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!state) return null;
  const ios = state.platform === "ios_safari" || state.platform === "ios_other";

  async function install() {
    setBusy(true);
    try {
      const outcome = await promptInstall();
      if (outcome === "accepted") setDone(true);
      else if (outcome === "dismissed") {
        onSnooze?.();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  const notNow = () => {
    onSnooze?.();
    onClose();
  };

  return (
    <BottomSheet title={ios ? c.title : c.titleInstall} onClose={notNow}>
      <div className="flex flex-col gap-4 pb-2">
        {done || state.installed ? (
          <>
            <p role="status" className="font-semibold">
              {c.installed}
            </p>
            <Button onClick={onClose}>{c.gotIt}</Button>
          </>
        ) : (
          <>
            <p className="text-muted">{c.body}</p>
            {state.canPrompt ? (
              <Button onClick={install} disabled={busy}>
                {busy ? c.installing : c.install}
              </Button>
            ) : (
              <InstallSteps platform={state.platform} forPush={forPush} />
            )}
            {!state.canPrompt && <Button onClick={onClose}>{c.gotIt}</Button>}
            <Button variant="ghost" onClick={notNow} disabled={busy}>
              {c.notNow}
            </Button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
