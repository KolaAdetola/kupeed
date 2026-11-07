"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { THIS_OR_THAT_ROUNDS, copy, makeMove, totState, type GameSession, type ProfileCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { PhotoCircle } from "@/components/games/avatar";
import { QuestionIcon } from "@/components/games/icons";
import { gameError } from "@/components/games/helpers";
import { ErrorNote, cx } from "@/components/ui";

const c = copy.games.tot;

/** 9b: one question at a time, two big tilted cards. Answers stay hidden until you both finish. */
export function ThisOrThat({
  session,
  meId,
  other,
  onUpdate,
}: {
  session: GameSession;
  meId: string;
  other: ProfileCard;
  onUpdate: (s: GameSession) => void;
}) {
  const st = totState(session);
  const answers = session.mine.answers ?? [];
  const n = answers.length;
  const theirs = Object.entries(st.counts).find(([id]) => id !== meId)?.[1] ?? 0;
  const [saving, setSaving] = useState<0 | 1 | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(choice: 0 | 1) {
    if (saving !== null || n >= THIS_OR_THAT_ROUNDS) return;
    setSaving(choice);
    setError(null);
    try {
      onUpdate(await makeMove(getSupabase(), session.id, { q: n, choice }));
    } catch (e) {
      setError(gameError(e));
    } finally {
      setSaving(null);
    }
  }

  // I've answered everything: wait for the other person. The reveal opens by itself when they finish.
  if (n >= THIS_OR_THAT_ROUNDS) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <PhotoCircle photo={other.photos[0]} className="size-20" />
        <h2 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.waiting(other.first_name)}</h2>
        <p className="text-muted">{c.waitingBody}</p>
      </div>
    );
  }

  const q = st.questions[n];
  const theyAnsweredThis = theirs > n;

  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <div
        role="progressbar"
        aria-label={c.progress(n + 1, THIS_OR_THAT_ROUNDS)}
        aria-valuemin={1}
        aria-valuemax={THIS_OR_THAT_ROUNDS}
        aria-valuenow={n + 1}
        className="flex gap-2"
      >
        {Array.from({ length: THIS_OR_THAT_ROUNDS }, (_, i) => (
          <span key={i} className={cx("h-1.5 flex-1 rounded-full", i <= n ? "bg-coral" : "bg-outline")} />
        ))}
      </div>
      <p className="text-center text-sm font-bold text-indigo dark:text-ink">{c.progress(n + 1, THIS_OR_THAT_ROUNDS)}</p>

      <h2 key={q.id} className="font-display text-center text-[30px] leading-tight font-bold text-indigo dark:text-ink">
        {q.question}
      </h2>

      <div className="mt-2 grid grid-cols-2 gap-4">
        <button
          type="button"
          disabled={saving !== null}
          onClick={() => pick(0)}
          className="flex h-44 -rotate-3 flex-col items-center justify-center gap-3 rounded-[28px] bg-sunny font-display text-2xl font-bold text-ink-fixed shadow-chunky-sunny transition-transform active:translate-y-1 disabled:opacity-70"
        >
          <QuestionIcon icon={q.icon} className="size-8" />
          {q.a}
        </button>
        <button
          type="button"
          disabled={saving !== null}
          onClick={() => pick(1)}
          className="mt-3 flex h-44 rotate-2 flex-col items-center justify-center gap-3 rounded-[28px] bg-indigo font-display text-2xl font-bold text-cream shadow-chunky-indigo transition-transform active:translate-y-1 disabled:opacity-70"
        >
          <QuestionIcon icon={q.icon} className="size-8" />
          {q.b}
        </button>
      </div>

      <p className="text-center text-xs font-bold text-indigo dark:text-ink">{c.hint}</p>
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="mt-auto flex flex-col gap-3">
        <p aria-live="polite" className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-soft">
          <PhotoCircle photo={other.photos[0]} className="size-10" />
          <span className={cx("flex-1 text-sm font-semibold", !theyAnsweredThis && "text-muted")}>
            {theyAnsweredThis ? c.answeredStrip(other.first_name) : c.notYet(other.first_name)}
          </span>
          {theyAnsweredThis && (
            <span className="flex size-6 items-center justify-center rounded-full bg-mint text-ink-fixed">
              <Check aria-hidden className="size-4" />
            </span>
          )}
        </p>
        <p className="text-center text-xs text-muted">{c.hiddenNote}</p>
      </div>
    </div>
  );
}
