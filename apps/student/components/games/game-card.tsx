"use client";

import { useState } from "react";
import Link from "next/link";
import {
  copy,
  inviteGame,
  makeMove,
  quitGame,
  respondGame,
  totState,
  tttState,
  twoState,
  type GameSession,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, cx } from "@/components/ui";
import { GAME_ICONS, GAME_TINT } from "./icons";
import { gameError } from "./helpers";

const c = copy.games;
const card = c.card;

/**
 * A game in the chat, as a compact card: a coloured strip with the game's name and status, then what you can
 * do next. The invite card turns into the live card, so one card follows the game from "invited" to "finished".
 * Playful but kind: there is no "you lost".
 */
export function GameCard({
  session,
  meId,
  name,
  onUpdate,
}: {
  session: GameSession;
  meId: string;
  /** The other person's first name. */
  name: string;
  onUpdate: (s: GameSession) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = session.invited_by === meId;
  const Icon = GAME_ICONS[session.game_type];
  const href = `/matches/${session.match_id}/games/${session.id}`;

  async function act(fn: () => Promise<GameSession>) {
    setBusy(true);
    setError(null);
    try {
      onUpdate(await fn());
    } catch (e) {
      setError(gameError(e));
    } finally {
      setBusy(false);
    }
  }
  const sb = () => getSupabase();

  // ---- the status line in the strip and the body ---------------------------------------------------
  let status: string;
  let body: React.ReactNode = null;

  if (session.status === "invited") {
    status = mine ? card.youInvited(name) : card.wantsToPlay(name);
    body = mine ? (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted">{card.waitingToStart}</p>
        <TextButton disabled={busy} onClick={() => act(() => quitGame(sb(), session.id))}>
          {card.withdraw}
        </TextButton>
      </div>
    ) : (
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => respondGame(sb(), session.id, true))}
          className="font-display min-h-11 flex-1 rounded-2xl bg-coral px-3 text-base font-semibold text-ink-fixed shadow-chunky-coral active:translate-y-1 disabled:opacity-60"
        >
          {card.lets}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => respondGame(sb(), session.id, false))}
          className="font-display min-h-11 flex-1 rounded-2xl bg-card px-3 text-base font-semibold text-indigo ring-2 ring-outline disabled:opacity-60 dark:text-ink"
        >
          {card.notNow}
        </button>
      </div>
    );
  } else if (session.status === "active") {
    if (session.game_type === "tic_tac_toe") {
      const s = tttState(session);
      const myTurn = session.turn_user_id === meId;
      const myMark = s.marks[meId];
      status = myTurn ? card.yourTurn : card.theirTurn(name);
      body = (
        <div className="flex items-center gap-4">
          <MiniBoard board={s.board} myMark={myMark} enabled={myTurn && !busy} onPick={(cell) => act(() => makeMove(sb(), session.id, { cell }))} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-sm text-muted">{myTurn ? c.ttt.yourMark(card.tttMark[myMark]) : card.theirTurn(name)}</p>
          </div>
        </div>
      );
    } else if (session.game_type === "this_or_that") {
      const s = totState(session);
      const myDone = s.counts[meId] ?? 0;
      const theirDone = Math.max(0, ...Object.entries(s.counts).filter(([id]) => id !== meId).map(([, n]) => n));
      status = `${c.names.this_or_that}`;
      body = (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">
            {myDone >= 5 ? c.tot.waiting(name) : theirDone >= 5 ? c.tot.answeredStrip(name) : c.tot.progress(Math.min(myDone + 1, 5), 5)}
          </p>
          <OpenLink href={href}>{myDone >= 5 ? card.open : card.continue}</OpenLink>
        </div>
      );
    } else {
      const s = twoState(session);
      const myTurn = session.turn_user_id === meId || (s.phase === "revealed" && !s.writers_done.includes(meId));
      status = myTurn ? card.yourTurn : card.theirTurn(name);
      body = (
        <div className="flex items-center justify-end">
          <OpenLink href={href}>{myTurn ? card.play : card.open}</OpenLink>
        </div>
      );
    }
  } else if (session.status === "finished") {
    status = card.finished;
    if (session.game_type === "this_or_that") {
      body = (
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold">{card.matchCount(totState(session).reveal?.matches ?? 0)}</p>
          <Link href={href} className="min-h-11 content-center text-sm font-bold text-coral-text underline underline-offset-4">
            {card.seeAnswers}
          </Link>
        </div>
      );
    } else if (session.game_type === "tic_tac_toe") {
      const s = tttState(session);
      body = (
        <div className="flex items-center gap-4">
          <MiniBoard board={s.board} myMark={s.marks[meId]} enabled={false} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="font-bold">{session.winner_id === null ? card.draw : session.winner_id === meId ? card.youWon : card.won(name)}</p>
            <TextButton disabled={busy} onClick={() => act(() => inviteGame(sb(), session.match_id, session.game_type))}>
              {card.rematch}
            </TextButton>
          </div>
        </div>
      );
    } else {
      body = (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">{c.two.doneTitle}</p>
          <TextButton disabled={busy} onClick={() => act(() => inviteGame(sb(), session.match_id, session.game_type))}>
            {card.rematch}
          </TextButton>
        </div>
      );
    }
  } else {
    status = session.status === "declined" ? card.declined : session.status === "quit" ? card.quit : card.expired;
  }

  return (
    <li className={cx("flex w-full", mine ? "justify-end" : "justify-start")}>
      <article aria-label={c.names[session.game_type]} className="w-full max-w-[19rem] overflow-hidden rounded-3xl bg-card shadow-soft">
        <header className={cx("flex items-center gap-2 px-3 py-2 text-ink-fixed", GAME_TINT[session.game_type].strip)}>
          <Icon aria-hidden className="size-4 shrink-0" />
          <span className="truncate text-xs font-bold">
            {c.names[session.game_type]} · {status}
          </span>
        </header>
        {(body || error) && (
          <div className="flex flex-col gap-2 p-3">
            {body}
            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
        )}
      </article>
    </li>
  );
}

/** A finished game's result line, shown as its own small card (for example "Tic-tac-toe finished: a draw"). */
export function GameResultCard({ session, text, mine }: { session: GameSession | undefined; text: string; mine: boolean }) {
  const type = session?.game_type;
  const Icon = type ? GAME_ICONS[type] : GAME_ICONS.this_or_that;
  const strip = type ? GAME_TINT[type].strip : "bg-sunk";
  return (
    <li className={cx("flex w-full", mine ? "justify-end" : "justify-start")}>
      <article className="w-full max-w-[19rem] overflow-hidden rounded-3xl bg-card shadow-soft">
        <header className={cx("flex items-center gap-2 px-3 py-2 text-ink-fixed", strip)}>
          <Icon aria-hidden className="size-4 shrink-0" />
          <span className="truncate text-xs font-bold">{type ? c.names[type] : ""}</span>
        </header>
        <div className="flex items-center justify-between gap-3 p-3">
          <p className="text-sm font-semibold">{text}</p>
          {session?.game_type === "this_or_that" && session.status === "finished" && (
            <Link
              href={`/matches/${session.match_id}/games/${session.id}`}
              className="min-h-11 shrink-0 content-center text-sm font-bold text-coral-text underline underline-offset-4"
            >
              {card.seeAnswers}
            </Link>
          )}
        </div>
      </article>
    </li>
  );
}

function TextButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...props} className="min-h-11 self-start text-sm font-bold text-indigo underline underline-offset-4 disabled:opacity-60 dark:text-ink">
      {children}
    </button>
  );
}

function OpenLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-display inline-flex min-h-11 items-center rounded-2xl bg-coral px-5 text-base font-semibold text-ink-fixed shadow-chunky-coral active:translate-y-1">
      {children}
    </Link>
  );
}

/** A 3x3 board. Squares are buttons only when it's your turn and they're empty. */
function MiniBoard({
  board,
  myMark,
  enabled,
  onPick,
}: {
  board: (null | "x" | "o")[];
  myMark: "x" | "o";
  enabled: boolean;
  onPick?: (cell: number) => void;
}) {
  return (
    <div role="group" aria-label={c.names.tic_tac_toe} className="grid shrink-0 grid-cols-3 gap-1.5">
      {board.map((mark, i) => {
        const label = c.ttt.cell(i + 1, mark ? (mark === "x" ? c.ttt.x : c.ttt.o) : c.ttt.empty);
        const canPlay = enabled && mark === null;
        return (
          <button
            key={i}
            type="button"
            aria-label={label}
            disabled={!canPlay}
            onClick={() => onPick?.(i)}
            className={cx(
              "flex size-11 items-center justify-center rounded-xl bg-lilac font-display text-xl font-bold text-ink-fixed",
              canPlay && "ring-2 ring-coral active:scale-95",
              mark === myMark && "bg-coral-tint",
            )}
          >
            <span aria-hidden>{mark ? card.tttMark[mark] : ""}</span>
          </button>
        );
      })}
    </div>
  );
}
