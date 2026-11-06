"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import {
  copy,
  getDailyFeed,
  recordDecision,
  type DailyFeed,
  type Decision,
  type DecisionResult,
  type VerificationStatus,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { MatchCard } from "@/components/match-card";
import { MatchCelebration } from "@/components/match-celebration";
import { GrassScene } from "@/components/illustrations";
import { ErrorNote, Spinner, VerificationPill, buttonClass, cx } from "@/components/ui";

export function TodayFeed() {
  const [feed, setFeed] = useState<DailyFeed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [match, setMatch] = useState<DecisionResult | null>(null);

  const load = useCallback(async () => {
    try {
      setFeed(await getDailyFeed(getSupabase()));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  async function decide(decision: Decision) {
    if (!feed || feed.state === "not_eligible") return;
    const card = feed.cards[0];
    setBusy(true);
    setError(null);
    try {
      const result = await recordDecision(getSupabase(), card.profile.user_id, decision);
      if (result.matched) setMatch(result);
      const cards = feed.cards.slice(1);
      setFeed({ ...feed, cards, remaining: cards.length, state: cards.length ? "ready" : "caught_up" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !feed) return <ErrorNote>{error}</ErrorNote>;
  if (!feed) return <Spinner label="Loading today's people" />;

  if (feed.state === "not_eligible") return <NotEligible status={feed.verification_status} />;

  const card = feed.cards[0];
  const seen = feed.total - feed.remaining;

  return (
    <>
      <header className="mb-4 flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold text-indigo dark:text-ink">
          {feed.state === "caught_up" ? "That's everyone for today" : copy.today.count(feed.total)}
        </h1>
        {feed.total > 0 && (
          <div className="mt-2 flex gap-1.5" aria-label={`Suggestion ${Math.min(seen + 1, feed.total)} of ${feed.total}`}>
            {Array.from({ length: feed.total }).map((_, i) => (
              <span key={i} className={cx("h-1.5 flex-1 rounded-full", i <= seen ? "bg-coral" : "bg-outline")} />
            ))}
          </div>
        )}
      </header>

      {error && <ErrorNote>{error}</ErrorNote>}

      {card ? (
        <MatchCard
          key={card.suggestion_id}
          profile={card.profile}
          busy={busy}
          onInterested={() => decide("interested")}
          onPass={() => decide("pass")}
        />
      ) : (
        <CaughtUp />
      )}

      {match?.matched && match.other && match.match_id && (
        <MatchCelebration other={match.other} matchId={match.match_id} onClose={() => setMatch(null)} />
      )}
    </>
  );
}

function CaughtUp() {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <GrassScene />
      <h2 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{copy.today.caughtUp}</h2>
      <p className="text-muted">{copy.today.caughtUpBody}</p>
      <Link href="/matches" className="flex w-full items-center gap-3 rounded-3xl bg-card p-4 text-left shadow-soft">
        <span className="flex size-11 items-center justify-center rounded-2xl bg-coral-tint text-coral-deep">
          <MessageCircle aria-hidden className="size-5" />
        </span>
        <span className="font-bold">Check your chats</span>
      </Link>
    </div>
  );
}

function NotEligible({ status }: { status: VerificationStatus }) {
  const needsVerification = status !== "verified";
  return (
    <div className="flex flex-col gap-5 pt-6">
      <VerificationPill status={status} />
      <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">
        {needsVerification ? "Let’s get you verified first" : "Almost there, finish your profile"}
      </h1>
      <p className="text-muted">
        {needsVerification
          ? "Everyone here is a verified student. That’s what keeps it real."
          : "Add your photos, prompts and stickers so people have something to say hi to."}
      </p>
      <Link href={needsVerification ? "/verify" : "/onboarding"} className={buttonClass("primary")}>
        {needsVerification ? "Verify my student status" : "Finish my profile"}
      </Link>
    </div>
  );
}
