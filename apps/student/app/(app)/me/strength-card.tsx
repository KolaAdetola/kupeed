"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { copy, loadMyProfile, profileStrength, type Strength } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

const c = copy.strength;

/** Shown to the student only. Counts their own photos, prompts, stickers and intent. */
export function StrengthCard() {
  const [s, setS] = useState<Strength | null>(null);

  useEffect(() => {
    loadMyProfile(getSupabase()).then(
      (p) => setS(profileStrength({ photos: p.photos.length, prompts: p.prompts.length, stickers: p.interestIds.length, hasIntent: Boolean(p.intent) })),
      () => {}, // a nice-to-have: if it can't load, show nothing
    );
  }, []);

  if (!s) return null;
  const tip = s.tip;

  return (
    <section aria-labelledby="strength-title" className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="strength-title" className="font-bold">{c.title}</h2>
        <span className="text-sm font-bold text-muted">{c.outOf(s.score)}</span>
      </div>
      <div role="progressbar" aria-valuenow={s.score} aria-valuemin={0} aria-valuemax={100} aria-labelledby="strength-title" className="h-2.5 overflow-hidden rounded-full bg-outline">
        <div className="h-full rounded-full bg-mint" style={{ width: `${s.score}%` }} />
      </div>
      <p className="text-sm">{tip ? c.tips[tip.part](tip.have, tip.want) : c.full}</p>
      {tip && (
        <Link href="/me/edit" className="flex min-h-11 items-center self-start font-bold text-coral-text">
          {c.cta}
        </Link>
      )}
      <p className="text-xs text-muted">{c.private}</p>
    </section>
  );
}
