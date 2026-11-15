"use client";

import { useEffect, useState, type ReactNode } from "react";
import { copy, getProfileCard, type ProfileCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { MatchCard } from "@/components/match-card";
import { ErrorNote, Spinner } from "@/components/ui";

const c = copy.handle.profile;

/**
 * Someone's full profile, shown before you connect. It comes from get_profile_card(), the same RPC (and so the same privacy
 * rules) as a feed card: hall and year only if they chose to share them, never birth date or email. The server only allows it
 * for a person you just found by handle or who sent you a request, and it can't be tapped into a decision.
 */
export function ProfileSheet({ userId, onClose, footer }: { userId: string; onClose: () => void; footer?: ReactNode }) {
  const [card, setCard] = useState<ProfileCard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getProfileCard(getSupabase(), userId).then(setCard, () => setFailed(true));
  }, [userId]);

  return (
    <BottomSheet title={c.title} onClose={onClose} footer={footer}>
      <div className="flex flex-col gap-4 pb-2">
        {failed ? <ErrorNote>{c.failed}</ErrorNote> : !card ? <Spinner /> : <MatchCard profile={card} />}
      </div>
    </BottomSheet>
  );
}
