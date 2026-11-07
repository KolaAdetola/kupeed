"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { answerDailyQuestion, copy, getDailyQuestion, RpcError, type DailyQuestion } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { usePose } from "@/lib/motion";
import { ErrorNote, cx } from "@/components/ui";

const c = copy.today.question;

/**
 * Today's campus question. Answer first, then see how everyone else answered, as percentages only
 * and only once enough students have answered (the database decides; we just draw what it returns).
 * The card disappears when there's no question today or the call isn't available yet.
 */
export function DailyQuestionCard() {
  const { pose } = usePose();
  const [q, setQ] = useState<DailyQuestion | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDailyQuestion(getSupabase()).then(setQ, () => setQ(null));
  }, []);

  if (!q) return null;

  async function answer(option: number) {
    if (!q || saving !== null || q.my_option !== null) return;
    setSaving(option);
    setError(null);
    try {
      setQ(await answerDailyQuestion(getSupabase(), q.id, option));
    } catch (e) {
      setError(e instanceof RpcError && e.code === "P0002" ? c.closed : c.failed);
    } finally {
      setSaving(null);
    }
  }

  const answered = q.my_option !== null;

  return (
    <section aria-labelledby="question-title" className="flex flex-col gap-3 rounded-3xl bg-card p-4 text-left shadow-soft">
      <h2 id="question-title" className="text-sm font-bold text-muted">
        {c.title}
      </h2>
      <p className="font-display text-xl leading-snug font-bold text-indigo dark:text-ink">{q.question}</p>

      <ul className="flex flex-col gap-2">
        {q.options.map((label, i) => {
          const mine = q.my_option === i;
          const pct = q.results?.[i];
          return (
            <li key={label}>
              {answered ? (
                <div className={cx("relative overflow-hidden rounded-2xl ring-2", mine ? "ring-mint" : "ring-outline")}>
                  {pct !== undefined && (
                    // The bar grows from the left: only a scale, so it stays on the GPU.
                    <motion.div
                      aria-hidden
                      className={cx("absolute inset-0 origin-left", mine ? "bg-mint-tint" : "bg-sunk")}
                      initial={{ scaleX: pose(0, pct / 100) }}
                      animate={{ scaleX: pct / 100 }}
                      transition={{ duration: 0.28, ease: "easeOut", delay: i * 0.05 }}
                    />
                  )}
                  <div className={cx("relative flex min-h-12 items-center justify-between gap-3 px-4 py-2", mine && pct !== undefined && "text-ink-fixed")}>
                    <span className="font-semibold">
                      {label}
                      {mine && <span className="sr-only"> ({c.yours})</span>}
                    </span>
                    <span className="flex items-center gap-2 text-sm font-bold">
                      {mine && <span aria-hidden className="size-2.5 rounded-full bg-mint" />}
                      {pct !== undefined && c.percent(pct)}
                    </span>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => answer(i)}
                  disabled={saving !== null}
                  className="flex min-h-12 w-full items-center rounded-2xl px-4 py-2 text-left font-semibold ring-2 ring-outline active:scale-[0.99] disabled:opacity-60"
                >
                  {saving === i ? c.saving : label}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {error && <ErrorNote>{error}</ErrorNote>}
      <p className="text-xs text-muted">{answered && q.results === null ? c.thanks : c.anonymous}</p>
    </section>
  );
}
