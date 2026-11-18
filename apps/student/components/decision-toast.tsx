"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { usePose } from "@/lib/motion";

/** `action` shows the screen's action button (Undo) next to the message. */
export type DecisionToastState = { id: number; message: string; action?: boolean } | null;

/**
 * The feed's toast: always in the same place (just above the tab bar), read out by screen readers (the live region stays on
 * the page and only its content changes), and it leaves on its own. The timer pauses while it's hovered or focused, so
 * someone reaching for Undo with a keyboard or a switch isn't rushed. With reduced motion it fades instead of sliding.
 */
export function DecisionToast({
  toast,
  durationMs,
  actionLabel,
  onAction,
  onDone,
}: {
  toast: DecisionToastState;
  durationMs: number;
  actionLabel?: string;
  onAction?: () => void;
  onDone: () => void;
}) {
  const { pose } = usePose();
  const timer = useRef<number | undefined>(undefined);
  const paused = useRef(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  const start = (ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!paused.current) doneRef.current();
    }, ms);
  };

  useEffect(() => {
    if (!toast) return;
    paused.current = false;
    start(durationMs);
    return () => window.clearTimeout(timer.current);
  }, [toast, durationMs]);

  const pause = () => {
    paused.current = true;
    window.clearTimeout(timer.current);
  };
  const resume = () => {
    paused.current = false;
    if (toast) start(2000);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.75rem)] z-30 flex justify-center px-4"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, ...pose({ y: 16 }, { y: 0 }) }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={{ duration: 0.2 }}
            onPointerEnter={pause}
            onPointerLeave={resume}
            onFocus={pause}
            onBlur={resume}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-indigo py-2 pr-2 pl-4 text-sm font-bold text-cream shadow-lifted dark:ring-1 dark:ring-white/20"
          >
            <span className={toast.action ? "py-1" : "py-2 pr-2"}>{toast.message}</span>
            {toast.action && onAction && (
              <button
                type="button"
                onClick={onAction}
                className="min-h-11 shrink-0 rounded-xl px-3 font-bold text-sunny underline underline-offset-4 hover:bg-white/10"
              >
                {actionLabel}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
