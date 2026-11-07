"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { GAME_LIST, copy, inviteGame, type GameSession, type GameType } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote, cx } from "@/components/ui";
import { GAME_ICONS, GAME_TINT } from "./icons";
import { gameError } from "./helpers";

const c = copy.games;

/**
 * "Play together": pick a game and invite the other person. A game only starts if they say yes.
 * Games already open in this chat can't be invited again (the database allows one of each type).
 */
export function PlaySheet({
  matchId,
  name,
  openTypes,
  onClose,
  onInvited,
}: {
  matchId: string;
  name: string;
  /** Game types that already have an open invite or game in this chat. */
  openTypes: GameType[];
  onClose: () => void;
  onInvited: (session: GameSession) => void;
}) {
  const firstFree = GAME_LIST.find((g) => g.available && !openTypes.includes(g.type as GameType))?.type as GameType | undefined;
  const [picked, setPicked] = useState<GameType | null>(firstFree ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      onInvited(await inviteGame(getSupabase(), matchId, picked));
      onClose();
    } catch (e) {
      setError(gameError(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={c.sheetTitle}
      onClose={onClose}
      footer={
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button disabled={!picked || busy} onClick={send}>
            {busy ? c.inviting : picked ? c.invite(name, c.names[picked]) : c.sheetTitle}
          </Button>
        </>
      }
    >
      <h2 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.sheetTitle}</h2>
      <p className="mt-1 mb-4 text-sm text-muted">{c.sheetIntro(name)}</p>
      <ul role="radiogroup" aria-label={c.sheetTitle} className="flex flex-col gap-2.5">
        {GAME_LIST.map(({ type, available }) => {
          const info = c.list[type];
          const Icon = GAME_ICONS[type];
          const open = available && openTypes.includes(type as GameType);
          const locked = !available || open;
          const on = picked === type;
          return (
            <li key={type}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                disabled={locked}
                onClick={() => setPicked(type as GameType)}
                className={cx(
                  "flex min-h-[72px] w-full items-center gap-3 rounded-3xl p-3 text-left ring-2 transition-colors",
                  on ? "bg-coral-tint text-ink-fixed ring-coral" : "bg-card ring-transparent",
                  locked && "opacity-60",
                )}
              >
                <span className={cx("flex size-12 shrink-0 items-center justify-center rounded-2xl text-ink-fixed", GAME_TINT[type].tile)}>
                  <Icon aria-hidden className="size-6" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cx("font-display text-lg leading-tight font-semibold", !on && "text-indigo dark:text-ink")}>{info.name}</span>
                  <span className={cx("text-xs", on ? "text-ink-fixed" : "text-muted")}>{open ? c.card.waitingToStart : info.blurb}</span>
                </span>
                <span
                  className={cx(
                    "flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold",
                    on ? "bg-white text-ink-fixed" : "bg-sunk text-muted",
                  )}
                >
                  {!available && <Lock aria-hidden className="size-3" />}
                  {info.time}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </BottomSheet>
  );
}
