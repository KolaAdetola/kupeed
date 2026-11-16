"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { motion } from "motion/react";
import { Reply } from "lucide-react";
import { PRIVATE_TEXT_CLASS, REACTIONS, copy, findSticker, type ChatMessage, type ChatReaction } from "@campus/shared";
import { usePose } from "@/lib/motion";
import { cx } from "@/components/ui";
import { QuoteChip } from "./quote";

const c = copy.chat;

/** How far a bubble follows the finger, and how far counts as "reply". */
const MAX_DRAG = 72;
const REPLY_AT = 56;
/** Hold this long, without moving, to open reactions. Moving further than the tolerance cancels it (that's a swipe or a scroll). */
const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE = 10;

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });
}

export function MessageBubble({
  message,
  quoted,
  mine,
  name,
  reactions,
  meId,
  showTime,
  seen,
  popIn,
  onReact,
  onReply,
  onJump,
  readOnly = false,
}: {
  message: ChatMessage;
  /** The message this one answers, or null if it can't be found. Only used when message.reply_to is set. */
  quoted: ChatMessage | null;
  mine: boolean;
  name: string;
  reactions: ChatReaction[];
  meId: string;
  showTime: boolean;
  seen: boolean;
  /** A message that just arrived (not history): it pops in. History appears without animating. */
  popIn: boolean;
  onReact: (sticker: string) => void;
  onReply: () => void;
  onJump: (id: string) => void;
  /** A past chat: no reactions, no swipe-to-reply, nothing to change. The message still reads the same. */
  readOnly?: boolean;
}) {
  const { pose } = usePose();
  const [open, setOpen] = useState(false);
  const [dx, setDx] = useState(0);

  const rowRef = useRef<HTMLLIElement>(null);

  // Swipe-to-reply. Only a clearly horizontal, rightward drag counts, so scrolling still works.
  const drag = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const dxRef = useRef(0);
  // The click a browser fires when a swipe or long press ends must not count as a tap.
  // A short time window (not a flag) so it can never get stuck and swallow a later keyboard press.
  const ignoreClickUntil = useRef(0);

  // Long-press for reactions.
  const pressTimer = useRef<number | undefined>(undefined);
  const longPressed = useRef(false);
  const clearPress = () => window.clearTimeout(pressTimer.current);

  function onPointerDown(e: PointerEvent<HTMLLIElement>) {
    if (readOnly) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, active: false };
    longPressed.current = false;
    clearPress();
    // Only a press on the bubble itself counts, not on the reaction chips or the quote above it.
    if ((e.target as HTMLElement).closest("[data-bubble]")) {
      pressTimer.current = window.setTimeout(() => {
        longPressed.current = true;
        drag.current = null; // it's a press now, not the start of a swipe
        setOpen(true);
        navigator.vibrate?.(12); // a small buzz where the phone supports it
      }, LONG_PRESS_MS);
    }
  }

  function onPointerMove(e: PointerEvent<HTMLLIElement>) {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (Math.hypot(mx, my) > MOVE_TOLERANCE) clearPress(); // moving means swipe or scroll, not a hold
    if (!d.active) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
        drag.current = null; // they're scrolling
        return;
      }
      if (mx > 10 && mx > Math.abs(my) * 1.5) {
        d.active = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        return;
      }
    }
    dxRef.current = Math.max(0, Math.min(mx, MAX_DRAG));
    setDx(dxRef.current);
  }

  function endDrag() {
    clearPress();
    const d = drag.current;
    drag.current = null;
    if (d?.active) {
      ignoreClickUntil.current = performance.now() + 400;
      if (dxRef.current >= REPLY_AT) onReply();
    } else if (longPressed.current) {
      ignoreClickUntil.current = performance.now() + 400;
    }
    longPressed.current = false;
    dxRef.current = 0;
    setDx(0);
  }

  // While the menu is open, a tap anywhere else (or Escape) closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: globalThis.PointerEvent) => {
      if (!rowRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // Don't leave a timer running if the message goes away mid-press.
  useEffect(() => () => window.clearTimeout(pressTimer.current), []);

  const isSticker = message.kind === "sticker";
  const sticker = isSticker ? findSticker(message.sticker) : undefined;
  const myReaction = reactions.find((r) => r.user_id === meId)?.sticker;

  // Group reactions by sticker: "💛 2".
  const counts = new Map<string, number>();
  for (const r of reactions) counts.set(r.sticker, (counts.get(r.sticker) ?? 0) + 1);

  return (
    <li
      ref={rowRef}
      id={`msg-${message.id}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      // A mouse isn't tracked once it leaves the row (a finger is), so leaving must also cancel a hold.
      onPointerLeave={clearPress}
      className="relative touch-pan-y rounded-2xl transition-shadow"
    >
      {/* The reply arrow that appears as you drag. */}
      <span
        aria-hidden
        style={{ opacity: Math.min(1, dx / REPLY_AT) }}
        className="absolute top-1/2 left-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-sunny text-ink-fixed"
      >
        <Reply className="size-5" />
      </span>

      <motion.div
        initial={popIn ? { opacity: 0, ...pose({ scale: 0.88, y: 8 }, { scale: 1, y: 0 }) } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.2, 0.9, 0.3, 1.15] }}
        style={{ transformOrigin: mine ? "bottom right" : "bottom left" }}
      >
      <div
        style={{ transform: `translateX(${dx}px)` }}
        className={cx("flex flex-col gap-1", mine ? "items-end" : "items-start", dx === 0 && "transition-transform")}
      >
        {message.reply_to && <QuoteChip quoted={quoted} mine={mine} meId={meId} name={name} onJump={onJump} />}

        <button
          type="button"
          data-bubble
          aria-expanded={open}
          onClick={(e) => {
            if (readOnly || performance.now() < ignoreClickUntil.current) return; // read-only, or the end of a swipe or long press
            // A real mouse or touch tap does nothing (it's a long-press that opens reactions), but
            // keyboard Enter/Space and screen-reader activation arrive with detail 0: those can't
            // long-press, so for them activating the bubble toggles the menu.
            if (e.detail === 0) setOpen((o) => !o);
            else if (open) setOpen(false);
          }}
          onContextMenu={(e) => {
            // Right-click on desktop; also what some phones fire at the end of a long press.
            e.preventDefault();
            if (!readOnly) setOpen(true);
          }}
          className={cx(
            // select-none + no iOS callout: a long press must open reactions, not start selecting text.
            "relative max-w-[82%] text-left wrap-break-word whitespace-pre-wrap select-none [-webkit-touch-callout:none]",
            isSticker
              ? "text-6xl leading-none"
              : cx(
                  "rounded-3xl px-4 py-2.5 text-base",
                  message.kind === "starter"
                    ? "bg-sunny-tint text-ink-fixed"
                    : mine
                      ? "bg-indigo text-cream"
                      : "bg-card text-ink shadow-soft",
                  mine ? "rounded-br-lg" : "rounded-bl-lg",
                ),
          )}
        >
          <span className="sr-only">{mine ? c.from.me : c.from.them(name)}: </span>
          {message.kind === "starter" && (
            <span className="mb-0.5 block text-xs font-bold tracking-wide uppercase opacity-70">{c.starterTag}</span>
          )}
          {isSticker ? (
            <>
              <span aria-hidden>{sticker?.glyph ?? "✨"}</span>
              <span className="sr-only">{c.stickerLabel(sticker?.label ?? message.sticker ?? "")}</span>
            </>
          ) : (
            <span className={PRIVATE_TEXT_CLASS}>{message.body}</span>
          )}
          {!readOnly && <span className="sr-only">. {c.reactions.react}</span>}
        </button>

        {counts.size > 0 && (
          <ul className="flex gap-1.5" aria-label="Reactions">
            {[...counts.entries()].map(([slug, n]) => {
              const s = findSticker(slug);
              const yours = myReaction === slug;
              return (
                <li key={slug}>
                  <button
                    type="button"
                    onClick={() => onReact(slug)}
                    disabled={readOnly}
                    aria-pressed={yours}
                    aria-label={yours ? c.reactions.yours(s?.label ?? slug) : c.reactions.count(s?.label ?? slug, n)}
                    className={cx(
                      "relative flex h-8 items-center gap-1 rounded-full px-2.5 text-sm after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']",
                      yours ? "bg-sunny text-ink-fixed" : "bg-card text-ink shadow-soft",
                    )}
                  >
                    <span aria-hidden>{s?.glyph ?? "✨"}</span>
                    {n > 1 && <span className="text-xs font-bold">{n}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {open && !readOnly && (
          <div className="flex items-center gap-1 rounded-full bg-card p-1 shadow-lifted">
            <ul role="group" aria-label={c.reactions.pick} className="flex gap-1">
              {REACTIONS.map((r) => (
                <li key={r.slug}>
                  <button
                    type="button"
                    aria-pressed={myReaction === r.slug}
                    aria-label={r.label}
                    onClick={() => {
                      onReact(r.slug);
                      setOpen(false);
                    }}
                    className={cx("flex size-11 items-center justify-center rounded-full text-xl", myReaction === r.slug && "bg-sunny")}
                  >
                    <span aria-hidden>{r.glyph}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onReply();
              }}
              className="flex h-11 items-center gap-1.5 rounded-full bg-sunk px-3 text-sm font-bold text-indigo dark:text-ink"
            >
              <Reply aria-hidden className="size-4" />
              {c.reply.action}
            </button>
          </div>
        )}

        {showTime && (
          <span className="px-1 text-xs text-muted">
            {timeOf(message.created_at)}
            {mine && seen && ` · ${c.seen}`}
          </span>
        )}
      </div>
      </motion.div>
    </li>
  );
}
