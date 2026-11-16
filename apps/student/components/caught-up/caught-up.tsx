"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { copy, partOfDay, type DailyFeed } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { usePose } from "@/lib/motion";
import { CaughtUpScene } from "./scene";
import { CountdownCard } from "./countdown-card";
import { DailyQuestionCard } from "./daily-question-card";
import { ContextCard } from "./context-card";

type Empty = Extract<DailyFeed, { state: "ready" | "caught_up" }>;

/**
 * "You're all caught up". The picture follows the time of day in Lagos, then: a countdown to the next batch (or
 * "tomorrow" once today's cap is reached), the question of the day, and one card that points at something useful (unread
 * chats, or a tip for your profile). When nobody new is available it says so honestly, with no countdown and no fake
 * profiles. Nothing here shows other students, who liked whom, or any streak.
 */
export function CaughtUp({ feed, onRefresh }: { feed: Empty; onRefresh: () => void }) {
  const { pose } = usePose();
  const [part, setPart] = useState(() => partOfDay(new Date()));
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    // Keep the picture right if the screen stays open through sunset or sunrise.
    const t = window.setInterval(() => setPart(partOfDay(new Date())), 60_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    getSupabase()
      .auth.getSession()
      .then(({ data }) => setUserId(data.session?.user.id ?? null));
  }, []);

  const words = copy.today.caught[part];
  const poolEmpty = feed.reason === "pool_empty";
  const title = poolEmpty ? copy.today.poolEmpty.title : words.title;
  const body = poolEmpty ? copy.today.poolEmpty.body : feed.reason === "daily_max" ? words.bodyMax : words.body;

  return (
    <motion.div
      className="flex flex-col gap-4 text-center"
      initial={{ opacity: 0, ...pose({ y: 12 }, { y: 0 }) }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1, duration: 0.26 }}
    >
      <CaughtUpScene part={part} />
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{title}</h2>
        <p className="text-muted">{body}</p>
      </div>
      {userId && !poolEmpty && feed.next_batch_at && (
        <CountdownCard userId={userId} nextBatchAt={feed.next_batch_at} tomorrow={Boolean(feed.come_back_tomorrow)} onDue={onRefresh} />
      )}
      <DailyQuestionCard />
      <ContextCard />
    </motion.div>
  );
}
