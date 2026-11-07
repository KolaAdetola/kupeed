"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Clock } from "lucide-react";
import { copy, timeLeft, voteSocialPoll, type SocialPoll } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { usePose } from "@/lib/motion";
import { ThemeBanner } from "@/components/profile-view/banner";
import { ErrorNote, cx } from "@/components/ui";

const c = copy.campus.vote;

/**
 * "Vote on the first Kupeed Social", shown while there's no upcoming event. A vote is final. The
 * percentages only show once you've voted and enough students have; your own pick is outlined in coral.
 */
export function SocialPollCard({ poll: initial }: { poll: SocialPoll }) {
  const { pose } = usePose();
  const [poll, setPoll] = useState(initial);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  async function vote(option: number) {
    if (saving !== null || poll.my_option !== null) return;
    setSaving(option);
    setError(null);
    try {
      setPoll(await voteSocialPoll(getSupabase(), poll.id, option));
    } catch {
      setError(c.failed);
    } finally {
      setSaving(null);
    }
  }

  const voted = poll.my_option !== null;
  const left = timeLeft(poll.closes_at, now);

  return (
    <section aria-labelledby="poll-title" className="overflow-hidden rounded-3xl bg-card shadow-soft">
      <ThemeBanner theme="night_sky" className="relative h-[110px]" />
      <div className="flex flex-col gap-3 p-4">
        <h3 id="poll-title" className="font-display text-xl leading-tight font-bold text-indigo dark:text-ink">
          {poll.title}
        </h3>
        <ul className="flex flex-col gap-2">
          {poll.options.map((label, i) => {
            const mine = poll.my_option === i;
            const pct = poll.results?.[i];
            return (
              <li key={label}>
                {voted ? (
                  <div className={cx("relative overflow-hidden rounded-2xl bg-sunk ring-2", mine ? "ring-coral" : "ring-transparent")}>
                    {pct !== undefined && (
                      <motion.div
                        aria-hidden
                        className="absolute inset-0 origin-left bg-lilac"
                        initial={{ scaleX: pose(0, pct / 100) }}
                        animate={{ scaleX: pct / 100 }}
                        transition={{ duration: 0.28, ease: "easeOut", delay: i * 0.05 }}
                      />
                    )}
                    <div className={cx("relative flex min-h-12 items-center justify-between gap-3 px-4 py-2", pct !== undefined ? "text-ink-fixed" : "text-ink")}>
                      <span className="font-bold">
                        {label}
                        {mine && <span className="sr-only"> ({c.yours})</span>}
                      </span>
                      {pct !== undefined && <span className="text-sm font-bold">{copy.today.question.percent(pct)}</span>}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => vote(i)}
                    disabled={saving !== null}
                    className="flex min-h-12 w-full items-center rounded-2xl px-4 py-2 text-left font-bold ring-2 ring-outline active:scale-[0.99] disabled:opacity-60"
                  >
                    {saving === i ? copy.today.question.saving : label}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {error && <ErrorNote>{error}</ErrorNote>}
        {voted && poll.results === null && <p className="text-sm text-muted">{c.thanks}</p>}
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <Clock aria-hidden className="size-3.5" />
          {left ? c.closes(left) : c.closed}
        </p>
      </div>
    </section>
  );
}
