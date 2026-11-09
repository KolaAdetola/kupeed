"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dices, Send, Smile, X } from "lucide-react";
import { MESSAGE_MAX_LENGTH, PRIVATE_TEXT_CLASS, STICKERS, copy, loadStarters, type ConversationStarter } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, cx } from "@/components/ui";
import type { SendProblem } from "./use-chat";

const c = copy.chat;

/**
 * Text box plus a tray of stickers and conversation starters.
 * `onSend*` return a problem code instead of throwing, so the draft stays put when sending fails.
 */
export function Composer({
  onSendText,
  onSendSticker,
  onSendStarter,
  trayOpenByDefault,
  reply,
  onCancelReply,
  onTyping,
  prefill,
  onPrefillUsed,
  onPlay,
}: {
  onSendText: (body: string) => Promise<SendProblem | null>;
  onSendSticker: (slug: string) => Promise<SendProblem | null>;
  onSendStarter: (s: ConversationStarter) => Promise<SendProblem | null>;
  trayOpenByDefault: boolean;
  /** The message being answered, shown above the text box. */
  reply: { author: string; snippet: string } | null;
  onCancelReply: () => void;
  /** Called as they type, so the other person can see the "typing…" dots. */
  onTyping?: () => void;
  /** A suggested opener to put in the box (not sent). Used once, then onPrefillUsed is called. */
  prefill?: string | null;
  onPrefillUsed?: () => void;
  /** Opens the "Play together" sheet. */
  onPlay?: () => void;
}) {
  const [text, setText] = useState("");
  const [tray, setTray] = useState(trayOpenByDefault);
  const [starters, setStarters] = useState<ConversationStarter[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SendProblem | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // A game can leave a suggested opener ("Talk about the 8am thing"): put it in the box and let them edit it.
  useEffect(() => {
    if (!prefill) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time suggestion
    setText(prefill);
    inputRef.current?.focus();
    onPrefillUsed?.();
  }, [prefill, onPrefillUsed]);

  // Start typing straight away once a reply is chosen.
  useEffect(() => {
    if (reply) inputRef.current?.focus();
  }, [reply]);

  useEffect(() => {
    loadStarters(getSupabase()).then(setStarters).catch(() => setStarters([]));
  }, []);

  async function run(action: () => Promise<SendProblem | null>, onOk?: () => void) {
    setBusy(true);
    setProblem(null);
    const result = await action();
    setBusy(false);
    setProblem(result);
    if (!result) onOk?.();
  }

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    run(() => onSendText(body), () => {
      setText("");
      inputRef.current?.focus();
    });
  }

  const left = MESSAGE_MAX_LENGTH - text.length;

  return (
    <div className="flex flex-col gap-2 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {reply && (
        <div className="flex items-center gap-2 rounded-2xl border-l-4 border-coral bg-card py-2 pr-2 pl-3 shadow-soft">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs font-bold text-coral-text">{reply.author}</span>
            <span className="truncate text-sm text-muted">{reply.snippet}</span>
          </div>
          <button
            type="button"
            aria-label={c.reply.cancel}
            onClick={onCancelReply}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sunk text-muted"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      )}

      {problem && <ErrorNote>{problem === "ended" ? c.endedWhileSending : c.sendFailed}</ErrorNote>}

      {tray && (
        <div className="flex flex-col gap-3 rounded-3xl bg-card p-3 shadow-soft">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold tracking-wider text-muted uppercase">{c.tray.stickers}</h2>
            <button type="button" aria-label={c.tray.close} onClick={() => setTray(false)} className="flex size-11 items-center justify-center rounded-full bg-sunk text-muted">
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <ul className="grid grid-cols-6 gap-1">
            {STICKERS.map((s) => (
              <li key={s.slug}>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={s.label}
                  onClick={() => run(() => onSendSticker(s.slug), () => setTray(false))}
                  className="flex size-11 items-center justify-center rounded-xl text-2xl active:scale-90 disabled:opacity-50"
                >
                  <span aria-hidden>{s.glyph}</span>
                </button>
              </li>
            ))}
          </ul>
          <h2 className="text-xs font-bold tracking-wider text-muted uppercase">{c.tray.starters}</h2>
          {starters.length === 0 ? (
            <p className="text-sm text-muted">{c.tray.noStarters}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {starters.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(() => onSendStarter(s), () => setTray(false))}
                    className="w-full rounded-2xl bg-sunny-tint px-4 py-2.5 text-left text-sm font-semibold text-ink-fixed disabled:opacity-50"
                  >
                    {s.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form onSubmit={submit} className="flex items-end gap-2">
        {onPlay && (
          <button
            type="button"
            aria-label={copy.games.playButton}
            aria-haspopup="dialog"
            onClick={onPlay}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-coral-tint text-ink-fixed"
          >
            <Dices aria-hidden className="size-6" />
          </button>
        )}
        <button
          type="button"
          aria-label={c.tray.open}
          aria-expanded={tray}
          onClick={() => setTray((t) => !t)}
          className={cx("flex size-11 shrink-0 items-center justify-center rounded-full", tray ? "bg-sunny text-ink-fixed" : "bg-card text-indigo shadow-soft dark:text-ink")}
        >
          <Smile aria-hidden className="size-6" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <label htmlFor="chat-input" className="sr-only">
            {c.inputLabel}
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            rows={1}
            maxLength={MESSAGE_MAX_LENGTH}
            value={text}
            placeholder={c.inputPlaceholder}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value) onTyping?.();
            }}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter adds a new line.
              if (e.key === "Enter" && !e.shiftKey) submit(e);
            }}
            className={cx(PRIVATE_TEXT_CLASS, "max-h-32 min-h-12 w-full resize-none rounded-3xl border-2 border-line bg-card px-4 py-3 text-base outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint dark:focus:border-muted")}
          />
          {left <= 100 && <span className="px-2 pt-1 text-xs text-muted">{c.charsLeft(left)}</span>}
        </div>
        <button
          type="submit"
          aria-label={c.send}
          disabled={busy || text.trim().length === 0}
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-coral text-ink-fixed shadow-chunky-coral disabled:opacity-50 disabled:shadow-none"
        >
          <Send aria-hidden className="size-5" />
        </button>
      </form>
    </div>
  );
}
