"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { copy, getMyMatches, getProfileCard, type ProfileCard } from "@campus/shared";
import { useCouple } from "@/components/couples/couple-provider";
import { getSupabase } from "@/lib/supabase/client";
import { ProfileView } from "@/components/profile-view/profile-view";
import { Button, ErrorNote, Spinner, buttonClass } from "@/components/ui";
import dynamic from "next/dynamic";

// Loaded the first time it's opened, so it isn't part of this page's first download.
const MakeOfficialSheet = dynamic(() => import("@/components/couples/make-official-sheet").then((m) => m.MakeOfficialSheet), { ssr: false });
const SafetySheet = dynamic(() => import("../safety-sheet").then((m) => m.SafetySheet), { ssr: false });

const c = copy.profileView;

/** A match's full profile, with their banner. Opened from the chat header. */
export function MatchProfile({ matchId }: { matchId: string }) {
  const router = useRouter();
  const [card, setCard] = useState<ProfileCard | null>(null);
  const [matchedDays, setMatchedDays] = useState<number | undefined>();
  const [failed, setFailed] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [officialOpen, setOfficialOpen] = useState(false);
  const { status: couple, loaded: coupleLoaded } = useCouple();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = getSupabase();
        // Only people you're matched with: find this match, then ask for that person's card.
        const match = (await getMyMatches(sb)).find((m) => m.match_id === matchId);
        if (!match) throw new Error("not a match");
        const full = await getProfileCard(sb, match.other.user_id);
        if (alive) {
          setCard(full);
          setMatchedDays(Math.floor((Date.now() - new Date(match.created_at).getTime()) / 86_400_000));
        }
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [matchId, attempt]);

  if (failed) {
    return (
      <div className="flex flex-col gap-4 pt-6">
        <ErrorNote>{c.loadFailed}</ErrorNote>
        <Button
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          {c.retry}
        </Button>
        <Link href="/matches" className={buttonClass("secondary")}>
          {c.back}
        </Link>
      </div>
    );
  }
  if (!card) return <Spinner label="Loading profile" />;

  return (
    <>
      <ProfileView
        card={card}
        matchedDays={matchedDays}
        mode={{ kind: "match", backHref: `/matches/${matchId}`, chatHref: `/matches/${matchId}`, onSafety: () => setSafetyOpen(true) }}
      />
      {safetyOpen && (
        <SafetySheet
          other={card}
          matchId={matchId}
          onClose={() => setSafetyOpen(false)}
          onLeave={() => router.replace("/matches")}
          // Only when neither of you is already in a couple (the database checks the other person too).
          onOfficial={coupleLoaded && !couple ? () => { setSafetyOpen(false); setOfficialOpen(true); } : undefined}
        />
      )}
      {officialOpen && <MakeOfficialSheet matchId={matchId} other={card} onClose={() => setOfficialOpen(false)} onSent={() => router.replace(`/matches/${matchId}`)} />}
    </>
  );
}
