"use client";

import { startTransition, useCallback, useEffect, useRef, useState, ViewTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  copy,
  friendlyError,
  getMyFeed,
  recordDecision,
  undoDecision,
  type DailyFeed,
  type Decision,
  type DecisionResult,
  type VerificationStatus,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { sleep, usePose } from "@/lib/motion";
import { preloadPhotos, requestSignedUrls } from "@/lib/use-signed-urls";
import { DecisionBar, ProfileArticle } from "@/components/match-card";
import { FeedSkeleton } from "@/components/skeletons";
import { CaughtUp } from "@/components/caught-up/caught-up";
import { Heart } from "@/components/illustrations";
import { DecisionToast, type DecisionToastState } from "@/components/decision-toast";
import { PhotoLocked, PhotoPendingNote } from "@/components/photo-gate/photo-locked";
import { ErrorNote, Spinner, VerificationPill, buttonClass, cx } from "@/components/ui";
import dynamic from "next/dynamic";

// Loaded the first time it's opened, so it isn't part of this page's first download.
const MatchCelebration = dynamic(() => import("@/components/match-celebration").then((m) => m.MatchCelebration), { ssr: false });

/**
 * How a card arrives and leaves. All under 300ms; with "reduce motion" on, only the opacity
 * part plays (see MotionProvider), so it fades instead of flying.
 *  - fan:   the very first card of a session fans in from slightly off-angle
 *  - exit:  Interested sends it right, Pass slides it left
 */
function makeCardVariants(reduce: boolean, pose: <A, B>(start: A, rest: B) => A | B) {
  return {
    fan: { opacity: 0, ...pose({ y: 36, rotate: -7, scale: 0.9 }, { y: 0, rotate: 0, scale: 1 }) },
    enter: { opacity: 0, ...pose({ y: 18, scale: 0.94 }, { y: 0, scale: 1 }) },
    center: { opacity: 1, y: 0, x: 0, rotate: 0, scale: 1, transition: { duration: reduce ? 0.15 : 0.26 } },
    exit: (decision: Decision | null) =>
      reduce
        ? { opacity: 0, transition: { duration: 0.15 } } // fades where it is: no flying, no tilting
        : decision === "interested"
          ? { x: 480, rotate: 12, opacity: 0, transition: { duration: 0.22, ease: "easeIn" as const } }
          : { x: -480, rotate: -12, opacity: 0, transition: { duration: 0.22, ease: "easeIn" as const } },
  };
}

/** The stamp that lands on a card the moment you say Interested, just before it flies off. */
function HeartStamp() {
  const { pose } = usePose();
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 grid place-items-center"
      initial={{ opacity: 0, ...pose({ scale: 2.2, rotate: -26 }, { scale: 1, rotate: -12 }) }}
      animate={{ opacity: 1, scale: 1, rotate: -12 }}
      transition={{ duration: 0.14 }}
    >
      <Heart className="size-32 drop-shadow-xl" />
    </motion.div>
  );
}

export function TodayFeed() {
  const { reduce, pose } = usePose();
  const cardVariants = makeCardVariants(reduce, pose);
  const [feed, setFeed] = useState<DailyFeed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [match, setMatch] = useState<DecisionResult | null>(null);
  const [expanded, setExpanded] = useState(false);
  /** Which way the current card is leaving. The exit animation reads it. */
  const [leaving, setLeaving] = useState<Decision | null>(null);
  /** True until the first decision: the cards fan in only once, on first load. */
  const [fanIn, setFanIn] = useState(true);
  const [toast, setToast] = useState<DecisionToastState>(null);
  /** The Interested that can still be taken back: who, and the feed exactly as it was before the tap. */
  const undoable = useRef<{ userId: string; before: DailyFeed } | null>(null);
  /** Bumped by every load and every undo, so an older answer that arrives late never overwrites a newer state. */
  const loadSeq = useRef(0);
  const toastSeq = useRef(0);

  const closeToast = useCallback(() => {
    undoable.current = null;
    setToast(null);
  }, []);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const next = await getMyFeed(getSupabase());
      if (seq !== loadSeq.current) return;
      // Sign every card's first photo in one batch now, and load the first two images, so the cards open ready.
      const firsts = next.cards.map((c) => c.profile.photos[0]?.path);
      requestSignedUrls(firsts);
      preloadPhotos(firsts.slice(0, 2));
      setFeed(next);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  // Coming back to the app after a while: a new batch may be due, or someone new may have joined.
  const caughtUp = feed?.state === "caught_up";
  useEffect(() => {
    if (!caughtUp) return;
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [caughtUp, load]);

  async function decide(decision: Decision) {
    if (!feed || feed.state === "not_eligible" || feed.state === "in_couple" || feed.state === "locked" || busy) return;
    const card = feed.cards[0];
    const before = feed;
    closeToast(); // a new decision ends the chance to undo the last one
    setBusy(true);
    setError(null);
    setFanIn(false);
    setLeaving(decision); // the heart stamp shows now, and tells the exit animation which way to go
    const startedAt = performance.now();
    try {
      const result = await recordDecision(getSupabase(), card.profile.user_id, decision);
      await sleep(Math.max(0, 150 - (performance.now() - startedAt))); // let the stamp land before the card leaves
      // A match straight away: the celebration says it all, no toast. Otherwise Interested gets "Sent" with Undo; Pass is silent.
      if (result.matched) setMatch(result);
      else if (decision === "interested") {
        undoable.current = { userId: card.profile.user_id, before };
        setToast({ id: ++toastSeq.current, message: copy.today.sent, action: true });
      }
      const cards = feed.cards.slice(1);
      preloadPhotos([cards[1]?.profile.photos[0]?.path]); // the card after the next one
      setExpanded(false);
      setFeed({ ...feed, cards, remaining: cards.length, state: cards.length ? "ready" : "caught_up" });
      // That was the last card of the batch: ask the database what comes next (a countdown, or a new batch if one is due).
      if (cards.length === 0) void load();
    } catch (e) {
      setError(friendlyError(e));
      setLeaving(null); // it didn't go through: the card stays, so drop the stamp
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    const pending = undoable.current;
    if (!pending || busy) return;
    undoable.current = null;
    setBusy(true);
    try {
      await undoDecision(getSupabase(), pending.userId);
      loadSeq.current++; // a "what's next" load started by the last card must not replace the restored card
      setLeaving(null);
      setExpanded(false);
      setFeed(pending.before);
      setToast({ id: ++toastSeq.current, message: copy.today.undone });
    } catch {
      setToast({ id: ++toastSeq.current, message: copy.today.undoFailed });
    } finally {
      setBusy(false);
    }
  }

  if (error && !feed) return <ErrorNote>{error}</ErrorNote>;
  if (!feed) return <FeedSkeleton />;

  if (feed.state === "not_eligible") return <NotEligible status={feed.verification_status} />;
  // In a couple there is no feed: Today hands over to Us.
  if (feed.state === "in_couple") return <ToUs />;
  // No photo yet: nobody is shown to them, and they see nobody, until they add one.
  if (feed.state === "locked") return <PhotoLocked />;

  const card = feed.cards[0];
  // The last card keeps its stage until it has flown off, then the caught-up screen takes over.
  const onStage = Boolean(card) || leaving !== null;
  const seen = feed.total - feed.remaining;
  const peeks = Math.min(Math.max(feed.remaining - 1, 0), 2); // cards waiting behind the top one

  return (
    <>
      {feed.photo_pending && <PhotoPendingNote />}
      <header className="mb-4 flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold text-indigo dark:text-ink">
          {feed.state === "caught_up" ? copy.today.batchDone : copy.today.count(feed.total)}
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

      {onStage ? (
        <div className="flex flex-col gap-5">
          <div className="relative isolate">
            {/* The cards waiting behind this one, fanned out. They fan in once, on first load. */}
            {Array.from({ length: peeks }).map((_, i) => (
              <motion.div
                key={`peek-${i}`}
                aria-hidden
                className="absolute inset-0 -z-10 rounded-[32px] bg-card shadow-soft ring-1 ring-line"
                initial={{ opacity: 0, ...pose({ scale: 0.9, rotate: 0, y: 0 }, { scale: 1 - (i + 1) * 0.04, rotate: (i % 2 ? 1 : -1) * (i + 1) * 3.5, y: (i + 1) * 10 }) }}
                animate={{ opacity: 1 - i * 0.3, scale: 1 - (i + 1) * 0.04, rotate: (i % 2 ? 1 : -1) * (i + 1) * 3.5, y: (i + 1) * 10 }}
                transition={{ delay: 0.12 + i * 0.08, duration: 0.28 }}
              />
            ))}

            <AnimatePresence mode="wait" custom={leaving} onExitComplete={() => setLeaving(null)}>
              {card && (
              <motion.div
                key={card.suggestion_id}
                custom={leaving}
                variants={cardVariants}
                initial={fanIn ? "fan" : "enter"}
                animate="center"
                exit="exit"
                className="relative"
              >
                {/* Opening "See more" is a view transition: the card grows into the full profile in place. */}
                <ViewTransition name={`profile-${card.profile.user_id}`} default="none" update="profile-morph">
                  <ProfileArticle profile={card.profile} expanded={expanded} sharedAnswer={card.reasons?.shared_answer} />
                </ViewTransition>
                {leaving === "interested" && <HeartStamp />}
              </motion.div>
              )}
            </AnimatePresence>
          </div>

          {card && (
          <DecisionBar
            busy={busy}
            popped={leaving === "interested"}
            expanded={expanded}
            onToggle={() => startTransition(() => setExpanded((v) => !v))}
            onPass={() => decide("pass")}
            onInterested={() => decide("interested")}
          />
          )}
        </div>
      ) : (
        <CaughtUp feed={feed} onRefresh={load} />
      )}

      <DecisionToast toast={toast} durationMs={toast?.action ? 5000 : 2500} actionLabel={copy.today.undo} onAction={undo} onDone={closeToast} />

      {match?.matched && match.other && match.match_id && (
        <MatchCelebration other={match.other} matchId={match.match_id} onClose={() => setMatch(null)} />
      )}
    </>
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

/** Couples mode: there's no daily feed, so go to Us. */
function ToUs() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/us");
  }, [router]);
  return <Spinner />;
}
