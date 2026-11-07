"use client";

import { useEffect, useState } from "react";
import {
  DAYLIGHT_HOURS,
  addCoupleDate,
  copy,
  dayChoices,
  hourLabel,
  isBookable,
  lagosTime,
  loadMeetupSpots,
  type MeetupSpot,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote, cx } from "@/components/ui";
import { coupleError } from "./helpers";

const c = copy.couples.date;
const pad = (n: number) => String(n).padStart(2, "0");
const OTHER = "other";

/**
 * Plan a date for the two of you: a short title, a place (a campus date spot or your own words), a day and a time.
 * It's just for the two of you, so there's nothing to accept; it shows on the Next date card.
 */
export function PlanDateSheet({ coupleId, meId, onClose, onSaved }: { coupleId: string; meId: string; onClose: () => void; onSaved: () => void }) {
  const [now] = useState(() => new Date());
  const days = dayChoices(now);
  const [title, setTitle] = useState("");
  const [spots, setSpots] = useState<MeetupSpot[]>([]);
  const [place, setPlace] = useState<string | null>(null); // a spot id, or OTHER
  const [placeText, setPlaceText] = useState("");
  const [dayOffset, setDayOffset] = useState(days[1]?.offset ?? 0);
  const [time, setTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadMeetupSpots(getSupabase()).then(setSpots, () => {});
  }, []);

  const startsAt = time ? lagosTime(now, dayOffset, time) : null;
  const spot = spots.find((s) => s.id === place) ?? null;
  const ready = title.trim().length >= 2 && !!startsAt && isBookable(startsAt, now) && (spot !== null || (place === OTHER && placeText.trim().length > 0));

  async function save() {
    if (!startsAt) return;
    setBusy(true);
    setError(null);
    try {
      await addCoupleDate(getSupabase(), coupleId, meId, { title, startsAt, spotId: spot?.id ?? null, placeText: spot ? null : placeText });
      onSaved();
      onClose();
    } catch (e) {
      setError(coupleError(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={c.title}
      onClose={onClose}
      footer={
        <>
          {error && <ErrorNote>{error}</ErrorNote>}
          {!ready && <p className="text-xs text-muted">{c.needAll}</p>}
          <Button variant="trust" disabled={!ready || busy} onClick={save}>
            {busy ? c.saving : c.save}
          </Button>
        </>
      }
    >
      <label htmlFor="date-title" className="mb-1 block text-sm font-bold">{c.what}</label>
      <input id="date-title" maxLength={60} value={title} placeholder={c.whatPlaceholder} onChange={(e) => setTitle(e.target.value)} className="mb-5 h-12 w-full rounded-2xl bg-card px-4 ring-2 ring-outline" />

      <fieldset className="mb-5">
        <legend className="mb-2 text-sm font-bold">{c.where}</legend>
        <div className="flex flex-wrap gap-2">
          {spots.map((s) => (
            <Chip key={s.id} on={place === s.id} onClick={() => setPlace(s.id)}>{s.name}</Chip>
          ))}
          <Chip on={place === OTHER} onClick={() => setPlace(OTHER)}>{c.whereOther}</Chip>
        </div>
        {place === OTHER && (
          <input aria-label={c.placeLabel} maxLength={60} value={placeText} onChange={(e) => setPlaceText(e.target.value)} className="mt-3 h-12 w-full rounded-2xl bg-card px-4 ring-2 ring-outline" />
        )}
      </fieldset>

      <fieldset className="mb-5">
        <legend className="mb-2 text-sm font-bold">{c.day}</legend>
        <div className="flex flex-wrap gap-2">
          {days.map((d) => (
            <Chip key={d.offset} on={d.offset === dayOffset} onClick={() => setDayOffset(d.offset)}>{d.label}</Chip>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">{c.time}</legend>
        <div className="flex flex-wrap gap-2">
          {DAYLIGHT_HOURS.map((h) => {
            const hhmm = `${pad(h)}:00`;
            return (
              <Chip key={h} on={time === hhmm} disabled={!isBookable(lagosTime(now, dayOffset, hhmm), now)} onClick={() => setTime(hhmm)}>
                {hourLabel(h)}
              </Chip>
            );
          })}
        </div>
      </fieldset>
    </BottomSheet>
  );
}

function Chip({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cx("min-h-11 rounded-full px-4 text-sm font-bold ring-2 transition-colors disabled:opacity-40", on ? "bg-indigo text-cream ring-indigo" : "bg-card text-indigo ring-outline dark:text-ink")}
    >
      {children}
    </button>
  );
}
