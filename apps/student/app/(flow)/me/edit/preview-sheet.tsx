"use client";

import { useEffect, useState } from "react";
import { copy, getProfileCard, type ProfileCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { MatchCard } from "@/components/match-card";
import { ErrorNote, Spinner } from "@/components/ui";

const c = copy.editProfile;

/**
 * Shows the student their own card exactly as another student would see it.
 * It's fetched with the same get_profile_card() other students' cards come from, so the
 * hall and year only appear if they've chosen to share them. Nothing here can be tapped
 * into a decision: it's a read-only preview.
 */
export function PreviewSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [card, setCard] = useState<ProfileCard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getProfileCard(getSupabase(), userId).then(setCard, () => setFailed(true));
  }, [userId]);

  return (
    <BottomSheet title={c.previewTitle} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">{c.previewNote}</p>
        {failed ? <ErrorNote>{c.previewFailed}</ErrorNote> : !card ? <Spinner /> : <MatchCard profile={card} preview />}
      </div>
    </BottomSheet>
  );
}
