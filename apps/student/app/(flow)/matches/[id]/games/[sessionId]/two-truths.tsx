"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { STATEMENT_MAX_LENGTH, copy, makeMove, twoState, type GameSession, type ProfileCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { PhotoCircle } from "@/components/games/avatar";
import { gameError } from "@/components/games/helpers";
import { Button, ErrorNote, buttonClass, cx } from "@/components/ui";

const c = copy.games.two;

/** Two Truths and a Lie: one writes, the other guesses, then you swap. Calm and short. */
export function TwoTruths({
  session,
  meId,
  other,
  matchId,
  onUpdate,
}: {
  session: GameSession;
  meId: string;
  other: ProfileCard;
  matchId: string;
  onUpdate: (s: GameSession) => void;
}) {
  const router = useRouter();
  const st = twoState(session);
  const iWrite = st.writer === meId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState(["", "", ""]);
  const [lie, setLie] = useState<number | null>(null);
  const [guess, setGuess] = useState<number | null>(null);

  async function move(m: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      onUpdate(await makeMove(getSupabase(), session.id, m));
    } catch (e) {
      setError(gameError(e));
    } finally {
      setBusy(false);
    }
  }

  const stage = (children: React.ReactNode) => <div className="flex flex-1 flex-col gap-4 overflow-y-auto pt-6">{children}</div>;
  const waiting = (text: string) => (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <PhotoCircle photo={other.photos[0]} className="size-20" />
      <p className="max-w-xs text-lg font-semibold text-indigo dark:text-ink">{text}</p>
      <button type="button" onClick={() => router.replace(`/matches/${matchId}`)} className="min-h-11 font-bold text-indigo underline underline-offset-4 dark:text-ink">
        {c.back}
      </button>
    </div>
  );

  // ---- writing ------------------------------------------------------------------------------------
  if (st.phase === "writing") {
    if (!iWrite) return waiting(c.waitingWrite(other.first_name));
    const ready = drafts.every((d) => d.trim().length > 0) && lie !== null;
    return stage(
      <>
        <h2 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{c.writeTitle}</h2>
        <p className="text-muted">{c.writeBody(other.first_name)}</p>
        <ul className="flex flex-col gap-3">
          {drafts.map((d, i) => (
            <li key={i} className={cx("flex flex-col gap-2 rounded-3xl bg-card p-3 shadow-soft ring-2", lie === i ? "ring-coral" : "ring-transparent")}>
              <label htmlFor={`stmt-${i}`} className="text-sm font-bold">{c.statement(i + 1)}</label>
              <input
                id={`stmt-${i}`}
                maxLength={STATEMENT_MAX_LENGTH}
                value={d}
                onChange={(e) => setDrafts((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))}
                className="h-12 w-full rounded-2xl bg-sunk px-4"
              />
              <span className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted">{c.maxHint(STATEMENT_MAX_LENGTH - d.length)}</span>
                <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <input type="radio" name="lie" checked={lie === i} onChange={() => setLie(i)} className="size-5 accent-coral" />
                  {c.markLie}
                </label>
              </span>
            </li>
          ))}
        </ul>
        {error && <ErrorNote>{error}</ErrorNote>}
        {!ready && <p className="text-sm text-muted">{c.needAll}</p>}
        <Button variant="trust" disabled={!ready || busy} onClick={() => move({ type: "write", statements: drafts.map((d) => d.trim()), lie })}>
          {busy ? c.sending : c.send}
        </Button>
      </>,
    );
  }

  const statements = st.statements ?? [];

  // ---- guessing -----------------------------------------------------------------------------------
  if (st.phase === "guessing") {
    if (iWrite) return waiting(c.waitingGuess(other.first_name));
    return stage(
      <>
        <h2 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{c.guessTitle(other.first_name)}</h2>
        <p className="text-muted">{c.guessBody}</p>
        <ul role="radiogroup" aria-label={c.guessTitle(other.first_name)} className="flex flex-col gap-3">
          {statements.map((s, i) => (
            <li key={i}>
              <button
                type="button"
                role="radio"
                aria-checked={guess === i}
                onClick={() => setGuess(i)}
                className={cx("flex min-h-14 w-full items-center gap-3 rounded-3xl bg-card p-4 text-left font-semibold shadow-soft ring-2", guess === i ? "ring-coral" : "ring-transparent")}
              >
                <span className="font-display text-xl text-muted">{i + 1}</span>
                {s}
              </button>
            </li>
          ))}
        </ul>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button variant="trust" disabled={guess === null || busy} onClick={() => move({ type: "guess", index: guess })}>
          {c.guess}
        </Button>
      </>,
    );
  }

  // ---- reveal -------------------------------------------------------------------------------------
  const right = st.guess === st.lie;
  const bothWrote = st.writers_done.length >= 2;
  const myTurnToWrite = !bothWrote && !st.writers_done.includes(meId);
  return stage(
    <>
      <h2 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">
        {iWrite ? (right ? c.revealWriterRight(other.first_name) : c.revealWriterWrong(other.first_name)) : right ? c.revealRight : c.revealWrong}
      </h2>
      <ul className="flex flex-col gap-3">
        {statements.map((s, i) => {
          const isLie = i === st.lie;
          const guessed = i === st.guess;
          return (
            <li key={i} className={cx("flex flex-col gap-1 rounded-3xl p-4 shadow-soft", isLie ? "bg-sunny-tint text-ink-fixed" : "bg-card")}>
              <span className="font-semibold">{s}</span>
              <span className="flex flex-wrap gap-2 text-xs font-bold">
                {isLie && <span className="rounded-full bg-sunny px-2 py-0.5 text-ink-fixed">{c.lieWas}</span>}
                {guessed && (
                  <span className={cx("flex items-center gap-1 rounded-full px-2 py-0.5", isLie ? "bg-white text-ink-fixed" : "bg-sunk text-muted")}>
                    <Check aria-hidden className="size-3" />
                    {c.guessedThis}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {error && <ErrorNote>{error}</ErrorNote>}
      {myTurnToWrite && (
        <Button variant="trust" disabled={busy} onClick={() => move({ type: "swap" })}>
          {c.swap}
        </Button>
      )}
      {!bothWrote && !myTurnToWrite && <p className="text-muted">{c.waitingSwap(other.first_name)}</p>}
      {bothWrote && <p className="text-muted">{c.doneBody}</p>}
      <button type="button" onClick={() => router.replace(`/matches/${matchId}`)} className={buttonClass("ghost")}>
        {c.back}
      </button>
    </>,
  );
}
