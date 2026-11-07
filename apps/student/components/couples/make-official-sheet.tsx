"use client";

import { useEffect, useState } from "react";
import { EyeOff, Heart as HeartIcon, LogOut, Lock } from "lucide-react";
import { copy, getProfileCard, requestCouple, type Photo, type ProfileCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { PhotoCircle } from "@/components/games/avatar";
import { Heart } from "@/components/illustrations";
import { Button, ErrorNote } from "@/components/ui";
import { coupleError } from "./helpers";

const c = copy.couples.official;
const ROW_ICONS = [EyeOff, Lock, LogOut];

/** 10a: "Make it official?" Both photos, the Kupeed heart, and three plain reasons. Nothing starts unless they say yes. */
export function MakeOfficialSheet({
  matchId,
  other,
  onClose,
  onSent,
}: {
  matchId: string;
  other: ProfileCard;
  onClose: () => void;
  onSent: () => void;
}) {
  const [myPhoto, setMyPhoto] = useState<Photo | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getUser().then(({ data }) => {
      if (data.user) getProfileCard(sb, data.user.id).then((card) => setMyPhoto(card.photos[0]), () => {});
    });
  }, []);

  async function ask() {
    setBusy(true);
    setError(null);
    try {
      await requestCouple(getSupabase(), matchId);
      onSent();
      onClose();
    } catch (e) {
      setError(coupleError(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={c.menu}
      onClose={onClose}
      footer={
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button disabled={busy} onClick={ask}>
            {busy ? c.asking : c.ask(other.first_name)}
          </Button>
          <button type="button" onClick={onClose} disabled={busy} className="min-h-11 self-center font-bold text-indigo underline-offset-4 hover:underline dark:text-ink">
            {c.notYet}
          </button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="relative flex items-center" aria-hidden>
          <PhotoCircle photo={myPhoto} className="size-24 ring-4 ring-surface" />
          <PhotoCircle photo={other.photos[0]} className="-ml-6 size-24 ring-4 ring-surface" />
          <Heart className="absolute -bottom-2 left-1/2 size-9 -translate-x-1/2" />
        </div>
        <h2 className="font-display text-[28px] leading-tight font-bold text-indigo dark:text-ink">{c.title}</h2>
        <p className="text-muted">{c.body(other.first_name)}</p>
        <ul className="flex w-full flex-col gap-1 rounded-3xl bg-sunk p-3 text-left">
          {c.rows.map((row, i) => {
            const Icon = i === 1 ? HeartIcon : ROW_ICONS[i];
            return (
              <li key={row} className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-lilac text-indigo">
                  <Icon aria-hidden className="size-4" />
                </span>
                {row}
              </li>
            );
          })}
        </ul>
      </div>
    </BottomSheet>
  );
}
