"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { copy } from "@campus/shared";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal sheet that slides up from the bottom: a dimmed backdrop, a header with a close
 * button, a scrolling body and an optional pinned footer (for Save). Escape, the backdrop
 * and the X all close it. Focus is kept inside while it's open and given back afterwards.
 *
 * `guard` lets a screen refuse to close (it returns false), for example while a section
 * would be left in a state the server rejects.
 */
export function BottomSheet({
  title,
  onClose,
  guard,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  guard?: () => boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const requestClose = useCallback(() => {
    if (!guard || guard()) onClose();
  }, [guard, onClose]);

  // Open: lock page scroll and move focus in. Close: undo both.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = panel.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button type="button" aria-label={copy.editProfile.close} tabIndex={-1} onClick={requestClose} className="absolute inset-0 bg-indigo-deep/60" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-sheet bg-surface shadow-lifted outline-none"
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
          <span className="text-xs font-bold tracking-wider text-muted uppercase">{title}</span>
          <button
            type="button"
            aria-label={copy.editProfile.close}
            onClick={requestClose}
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sunk text-muted"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pt-2 pb-5">{children}</div>
        {footer && (
          <div className="flex flex-col gap-3 border-t border-line px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </div>
  );
}
