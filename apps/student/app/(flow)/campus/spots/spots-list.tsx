"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { copy, loadMeetupSpots, type MeetupSpot } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { SpotCard } from "@/components/campus/spot-card";
import { ErrorNote, Spinner } from "@/components/ui";

const c = copy.campus;

/** All the date spots on campus. */
export function SpotsList() {
  const [spots, setSpots] = useState<MeetupSpot[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    loadMeetupSpots(getSupabase()).then(setSpots, () => setFailed(true));
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Link href="/campus" aria-label={c.event.back} className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink">
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{c.spots.listTitle}</h1>
      </div>
      <p className="text-muted">{c.spots.intro}</p>
      {failed ? (
        <ErrorNote>{c.loadFailed}</ErrorNote>
      ) : !spots ? (
        <Spinner />
      ) : spots.length === 0 ? (
        <p className="text-muted">{c.spots.none}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3">
          {spots.map((s, i) => (
            <li key={s.id} className="flex">
              <SpotCard spot={s} index={i} wide />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
