"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { copy, loadMyProfile, profileStrength, type Strength } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

const c = copy.strength;

const R = 24;
const CIRC = 2 * Math.PI * R;

/** Shown to the student only. Counts their own photos, prompts, stickers and intent. */
export function StrengthCard() {
  const [state, setState] = useState<{ s: Strength; prompts: number } | null>(null);

  useEffect(() => {
    loadMyProfile(getSupabase()).then(
      (p) =>
        setState({
          s: profileStrength({ photos: p.photos.length, prompts: p.prompts.length, stickers: p.interestIds.length, hasIntent: Boolean(p.intent) }),
          prompts: p.prompts.length,
        }),
      () => {}, // a nice-to-have: if it can't load, show nothing
    );
  }, []);

  if (!state) return null;
  const { s, prompts } = state;
  const tip = s.tip;

  const title = !tip ? c.card.full : tip.part === "prompts" ? c.card.prompts.title(prompts) : c.card[tip.part].title;
  const hint = !tip ? c.card.fullHint : c.card[tip.part].hint;

  const inner = (
    <>
      <span className="relative size-14 shrink-0">
        <svg viewBox="0 0 56 56" className="size-full -rotate-90" role="img" aria-label={c.outOf(s.score)}>
          <circle cx="28" cy="28" r={R} fill="none" strokeWidth="6" className="stroke-outline" />
          <circle cx="28" cy="28" r={R} fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - s.score / 100)} className="stroke-coral" />
        </svg>
        <span aria-hidden className="absolute inset-0 grid place-items-center text-sm font-bold">{s.score}%</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold">{title}</span>
        <span className="text-sm text-muted">{hint}</span>
        <span className="mt-0.5 text-xs text-muted">{c.private}</span>
      </span>
      {tip && <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />}
    </>
  );

  const cls = "flex items-center gap-4 rounded-3xl bg-card p-4 text-left shadow-soft";
  return tip ? (
    // Goes straight to the part of Edit profile that would fix it.
    <Link href={`/me/edit?section=${tip.part}`} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
