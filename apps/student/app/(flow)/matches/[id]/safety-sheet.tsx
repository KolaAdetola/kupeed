"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, EyeOff, Flag, Heart, HeartCrack, Trash2, X } from "lucide-react";
import { blockUser, copy, deleteChatForMe, hideUser, unmatch, type ProfileCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote } from "@/components/ui";
import { ReportForm } from "./report-form";

const c = copy.chatSafety;

type View = "menu" | "unmatch" | "block" | "hide" | "report" | "deleteForMe";
type Confirmable = Exclude<View, "menu" | "report">;

/**
 * The safety menu for one conversation. Calm on purpose: plain sentences,
 * no jokes, and every option says what happens and who is (not) told.
 */
export function SafetySheet({
  other,
  matchId,
  onClose,
  onLeave,
  onOfficial,
  ended = false,
}: {
  other: ProfileCard;
  matchId: string;
  /** A past chat: no Unmatch (it already ended); Delete for me instead. Report, block and hide still work. */
  ended?: boolean;
  onClose: () => void;
  onLeave: () => void;
  /** Offered from a match's profile when neither of you is in a couple: opens "Make it official?". */
  onOfficial?: () => void;
}) {
  const [view, setView] = useState<View>("menu");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [onClose, busy]);

  // Move focus to the heading whenever the sheet changes screen.
  useEffect(() => {
    headingRef.current?.focus();
  }, [view]);

  async function confirm(action: Confirmable) {
    setBusy(true);
    setError(null);
    try {
      const sb = getSupabase();
      if (action === "unmatch") await unmatch(sb, matchId);
      else if (action === "deleteForMe") await deleteChatForMe(sb, matchId);
      else if (action === "block") await blockUser(sb, other.user_id);
      else await hideUser(sb, other.user_id);
      onLeave();
    } catch {
      setError(c.failed);
      setBusy(false);
    }
  }

  const options: { view: Confirmable | "report"; icon: ReactNode; label: string; hint: string }[] = [
    ended
      ? { view: "deleteForMe", icon: <Trash2 aria-hidden className="size-5" />, label: c.deleteForMe.label, hint: c.deleteForMe.hint }
      : { view: "unmatch", icon: <HeartCrack aria-hidden className="size-5" />, label: c.unmatch.label, hint: c.unmatch.hint },
    { view: "block", icon: <Ban aria-hidden className="size-5" />, label: c.block.label, hint: c.block.hint },
    { view: "hide", icon: <EyeOff aria-hidden className="size-5" />, label: c.hide.label, hint: c.hide.hint },
    { view: "report", icon: <Flag aria-hidden className="size-5" />, label: c.report.label, hint: c.report.hint },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button type="button" aria-label={c.close} tabIndex={-1} onClick={() => !busy && onClose()} className="absolute inset-0 bg-indigo-deep/60" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="safety-title"
        className="relative flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-sheet bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lifted"
      >
        {view === "menu" && (
          <>
            <div className="flex items-start justify-between gap-3">
              <h2 id="safety-title" ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold text-indigo outline-none dark:text-ink">
                {c.title}
              </h2>
              <button type="button" aria-label={c.close} onClick={onClose} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sunk text-muted">
                <X aria-hidden className="size-5" />
              </button>
            </div>
            <p className="text-muted">{c.intro}</p>
            <ul className="flex flex-col gap-2">
              {onOfficial && (
                <li>
                  <button type="button" onClick={onOfficial} className="flex w-full items-start gap-3 rounded-3xl bg-card p-4 text-left shadow-soft">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-coral-tint text-ink-fixed">
                      <Heart aria-hidden className="size-5" />
                    </span>
                    <span className="flex flex-col gap-0.5">
                      <span className="font-bold">{copy.couples.official.menu}</span>
                      <span className="text-sm text-muted">{copy.couples.official.body(other.first_name)}</span>
                    </span>
                  </button>
                </li>
              )}
              {options.map((o) => (
                <li key={o.view}>
                  <button
                    type="button"
                    onClick={() => setView(o.view)}
                    className="flex w-full items-start gap-3 rounded-3xl bg-card p-4 text-left shadow-soft"
                  >
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lilac text-indigo">{o.icon}</span>
                    <span className="flex flex-col gap-0.5">
                      <span className="font-bold">{o.label}</span>
                      <span className="text-sm text-muted">{o.hint}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {(view === "unmatch" || view === "block" || view === "hide" || view === "deleteForMe") && (
          <>
            <h2 id="safety-title" ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold text-indigo outline-none dark:text-ink">
              {c[view].confirmTitle}
            </h2>
            <p className="text-muted">{c[view].confirmBody}</p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div className="flex flex-col gap-3">
              <Button variant="trust" disabled={busy} onClick={() => confirm(view)}>
                {busy ? c.working : c[view].confirm}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setView("menu")}>
                {c.cancel}
              </Button>
            </div>
          </>
        )}

        {view === "report" && (
          <ReportForm
            other={other}
            matchId={matchId}
            headingRef={headingRef}
            onBack={() => setView("menu")}
            onLeave={onLeave}
          />
        )}
      </div>
    </div>
  );
}
