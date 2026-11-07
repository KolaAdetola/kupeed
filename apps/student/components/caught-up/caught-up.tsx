"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { copy, partOfDay } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { usePose } from "@/lib/motion";
import { CaughtUpScene } from "./scene";
import { CountdownCard } from "./countdown-card";
import { DailyQuestionCard } from "./daily-question-card";
import { ContextCard } from "./context-card";

/**
 * "You're all caught up". The picture follows the time of day in Lagos, then: when the next people
 * arrive, the question of the day, and one card that points at something useful (unread chats, or a
 * tip for your profile). Nothing here shows other students, who liked whom, or any streak.
 */
export function CaughtUp() {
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

  return (
    <motion.div
      className="flex flex-col gap-4 text-center"
      initial={{ opacity: 0, ...pose({ y: 12 }, { y: 0 }) }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1, duration: 0.26 }}
    >
      <CaughtUpScene part={part} />
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{words.title}</h2>
        <p className="text-muted">{words.body}</p>
      </div>
      {userId && <CountdownCard userId={userId} />}
      <DailyQuestionCard />
      <ContextCard />
    </motion.div>
  );
}
