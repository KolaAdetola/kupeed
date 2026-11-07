"use client";

import { copy, findSticker, type ChatMessage } from "@campus/shared";
import { cx } from "@/components/ui";

const c = copy.chat;

/** One-line text standing in for a message when it's quoted. */
export function snippetOf(m: ChatMessage): string {
  if (m.kind === "sticker") {
    const s = findSticker(m.sticker);
    return `${s?.glyph ?? ""} ${c.reply.stickerSnippet(s?.label ?? m.sticker ?? "")}`.trim();
  }
  if (m.kind === "meetup") return copy.meetup.cardTitle;
  if (m.kind === "game_invite" || m.kind === "game_result" || m.kind === "couple_request") return m.body ?? "";
  return m.body ?? "";
}

/**
 * The quoted message shown above a reply. Tapping it jumps to the original.
 * When the original can't be found (for example it's out of reach), it shows a plain placeholder.
 */
export function QuoteChip({
  quoted,
  mine,
  meId,
  name,
  onJump,
}: {
  quoted: ChatMessage | null;
  mine: boolean;
  meId: string;
  name: string;
  onJump: (id: string) => void;
}) {
  const shell = cx(
    "-mb-3 flex max-w-[82%] flex-col rounded-2xl border-l-4 px-3 pt-1.5 pb-4 text-left text-xs",
    mine ? "border-coral bg-lilac text-ink-fixed" : "border-indigo bg-sunk text-ink dark:border-muted",
  );

  if (!quoted) {
    return (
      <span className={cx(shell, "opacity-70")}>
        <span className="font-bold">{c.reply.earlier}</span>
      </span>
    );
  }

  return (
    <button type="button" onClick={() => onJump(quoted.id)} aria-label={`${c.reply.jump}: ${snippetOf(quoted)}`} className={shell}>
      <span className="font-bold">{quoted.sender_id === meId ? c.from.me : c.from.them(name)}</span>
      <span className="line-clamp-2 break-words whitespace-pre-wrap opacity-80">{snippetOf(quoted)}</span>
    </button>
  );
}
