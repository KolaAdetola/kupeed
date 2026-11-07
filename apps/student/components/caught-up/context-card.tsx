"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Lightbulb, MessageCircle } from "lucide-react";
import { copy, getMyMatches, loadMyProfile, profileStrength } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

const c = copy.today.context;

type Pick = { kind: "unread"; count: number } | { kind: "tip"; text: string } | null;

/**
 * One card, chosen by priority: unread chats, then a tip for your own profile.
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
  return (
    <Link
      href={unread ? "/matches" : "/me/edit"}
      className="flex items-center gap-3 rounded-3xl bg-card p-4 text-left shadow-soft"
    >
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${unread ? "bg-coral-tint text-coral-deep" : "bg-sunny-tint text-ink-fixed"}`}>
        {unread ? <MessageCircle aria-hidden className="size-5" /> : <Lightbulb aria-hidden className="size-5" />}
      </span>
      <span className="flex flex-col">
        <span className="font-bold">{unread ? c.unread(pick.count) : pick.text}</span>
        <span className="text-sm font-bold text-coral-text">{unread ? c.unreadCta : c.tipCta}</span>
      </span>
    </Link>
  );
}
