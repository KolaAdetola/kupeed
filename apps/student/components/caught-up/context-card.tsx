"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Lightbulb, MessageCircle, Sparkles } from "lucide-react";
import { copy, getMyMatches, loadMyProfile, profileStrength, takeVibeNudge } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

const c = copy.today.context;

type Pick = { kind: "unread"; count: number } | { kind: "vibe"; questions: number } | { kind: "tip"; text: string } | null;

/**
 * One card, chosen by priority: unread chats, then (once, ever) the "Your vibe" reminder for someone who skipped it, then a
 * tip for your own profile.
 * (A third rung, an upcoming campus event, comes later once events exist.)
 * It only ever talks about YOUR chats and YOUR profile: nothing about other people's reactions.
 */
export function ContextCard() {
  const [pick, setPick] = useState<Pick>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = getSupabase();
      try {
        const matches = await getMyMatches(sb);
        const unread = matches.reduce((n, m) => n + (m.unread ?? 0), 0);
        if (unread > 0) return alive && setPick({ kind: "unread", count: unread });
      } catch {
        /* no chats info: fall through to the tip */
      }
      try {
        // The server says yes at most once, ever, and only after a first batch.
        const n = await takeVibeNudge(sb);
        if (n.show) return alive && setPick({ kind: "vibe", questions: n.questions });
      } catch {
        /* no reminder: fall through */
      }
      try {
        const p = await loadMyProfile(sb);
        const { tip } = profileStrength({
          photos: p.photos.length,
          prompts: p.prompts.length,
          stickers: p.interestIds.length,
          hasIntent: Boolean(p.intent),
        });
        if (tip && alive) setPick({ kind: "tip", text: copy.strength.tips[tip.part](tip.have, tip.want) });
      } catch {
        /* nothing to suggest */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (!pick) return null;

  const unread = pick.kind === "unread";
  if (pick.kind === "vibe") {
    return (
      <Link href="/me/vibe" className="flex items-center gap-3 rounded-3xl bg-card p-4 text-left shadow-soft">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lilac text-indigo">
          <Sparkles aria-hidden className="size-5" />
        </span>
        <span className="flex flex-col">
          <span className="font-bold">{copy.vibe.nudge(pick.questions)}</span>
          <span className="text-sm font-bold text-coral-text">{copy.vibe.nudgeCta}</span>
        </span>
      </Link>
    );
  }
  return (
    <Link
      href={unread ? "/matches" : "/me/edit"}
      className="flex items-center gap-3 rounded-3xl bg-card p-4 text-left shadow-soft"
    >
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${unread ? "bg-coral-tint text-coral-deep" : "bg-sunny-tint text-ink-fixed"}`}>
        {unread ? <MessageCircle aria-hidden className="size-5" /> : <Lightbulb aria-hidden className="size-5" />}
      </span>
      <span className="flex flex-col">
        <span className="font-bold">{pick.kind === "unread" ? c.unread(pick.count) : pick.text}</span>
        <span className="text-sm font-bold text-coral-text">{pick.kind === "unread" ? c.unreadCta : c.tipCta}</span>
      </span>
    </Link>
  );
}
