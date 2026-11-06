"use client";

import { useState } from "react";
import { REACTIONS, copy, findSticker, type ChatMessage, type ChatReaction } from "@campus/shared";
import { cx } from "@/components/ui";

const c = copy.chat;

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });
}

export function MessageBubble({
  message,
  mine,
  name,
  reactions,
  meId,
  showTime,
  seen,
  onReact,
}: {
  message: ChatMessage;
  mine: boolean;
  name: string;
  reactions: ChatReaction[];
  meId: string;
  showTime: boolean;
  seen: boolean;
  onReact: (sticker: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const isSticker = message.kind === "sticker";
  const sticker = isSticker ? findSticker(message.sticker) : undefined;
  const myReaction = reactions.find((r) => r.user_id === meId)?.sticker;

  // Group reactions by sticker: "💛 2".
  const counts = new Map<string, number>();
  for (const r of reactions) counts.set(r.sticker, (counts.get(r.sticker) ?? 0) + 1);

  return (
    <li className={cx("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          "max-w-[82%] text-left wrap-break-word whitespace-pre-wrap",
          isSticker
            ? "text-6xl leading-none"
            : cx(
                "rounded-3xl px-4 py-2.5 text-base",
                message.kind === "starter"
                  ? "bg-sunny-tint text-ink-fixed"
                  : mine
                    ? "rounded-br-lg bg-indigo text-cream"
                    : "rounded-bl-lg bg-card text-ink shadow-soft",
                mine && message.kind === "starter" && "rounded-br-lg",
                !mine && message.kind === "starter" && "rounded-bl-lg",
              ),
        )}
      >
        <span className="sr-only">{mine ? c.from.me : c.from.them(name)}: </span>
        {message.kind === "starter" && <span className="mb-0.5 block text-xs font-bold tracking-wide uppercase opacity-70">{c.starterTag}</span>}
        {isSticker ? (
          <>
            <span aria-hidden>{sticker?.glyph ?? "✨"}</span>
            <span className="sr-only">{c.stickerLabel(sticker?.label ?? message.sticker ?? "")}</span>
          </>
        ) : (
          message.body
        )}
        <span className="sr-only">. {c.reactions.react}</span>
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
                  aria-pressed={yours}
                  aria-label={yours ? c.reactions.yours(s?.label ?? slug) : c.reactions.count(s?.label ?? slug, n)}
                  className={cx(
                    "flex h-8 items-center gap-1 rounded-full px-2.5 text-sm",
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

      {open && (
        <ul role="group" aria-label={c.reactions.pick} className="flex gap-1 rounded-full bg-card p-1 shadow-lifted">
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
                className={cx("flex size-10 items-center justify-center rounded-full text-xl", myReaction === r.slug && "bg-sunny")}
              >
                <span aria-hidden>{r.glyph}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {showTime && (
        <span className="px-1 text-xs text-muted">
          {timeOf(message.created_at)}
          {mine && seen && ` · ${c.seen}`}
        </span>
      )}
    </li>
  );
}
