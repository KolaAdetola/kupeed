"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import {
  DAYLIGHT_HOURS,
  copy,
  dayChoices,
  formatPlanTime,
  hourLabel,
  isBookable,
  isDaylight,
  lagosTime,
  loadMeetupSpots,
  proposeMeetup,
  type MeetupSpot,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote, Spinner, cx } from "@/components/ui";
import { SpotGlyph, meetupError } from "./helpers";

const c = copy.meetup;
type Step = 0 | 1 | 2;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Plan a meetup in three steps: a place, a day and time, then a short first-meet checklist. Sending puts an
 * invite card in the chat for the other person to accept or decline.
 */
export function PlanSheet({ matchId, onClose, onSent }: { matchId: string; onClose: () => void; onSent: () => void }) {
  const [step, setStep] = useState<Step>(0);
  const [spots, setSpots] = useState<MeetupSpot[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [spotId, setSpotId] = useState<string | null>(null);
  // "Now" is fixed while the sheet is open, so the options don't shift under a thumb.
  const [now] = useState(() => new Date());
  const days = dayChoices(now);
  const [dayOffset, setDayOffset] = useState(days[1]?.offset ?? 0);
  const [time, setTime] = useState<string | null>(null); // "14:00"
  const [custom, setCustom] = useState(false);
  const [ticked, setTicked] = useState<boolean[]>(() => c.checklist.map(() => false));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadMeetupSpots(getSupabase())
      .then((list) => alive && setSpots(list))
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const spot = spots?.find((s) => s.id === spotId) ?? null;
  const startsAt = time ? lagosTime(now, dayOffset, time) : null;
  const bookable = startsAt ? isBookable(startsAt, now) : false;
  const late = startsAt && bookable ? !isDaylight(startsAt) : false;

  async function send() {
    if (!spot || !startsAt) return;
    setBusy(true);
    setError(null);
    try {
      await proposeMeetup(getSupabase(), matchId, spot.id, startsAt);
      onSent();
      onClose();
    } catch (e) {
      setError(meetupError(e));
      setBusy(false);
    }
  }

  const canNext = step === 0 ? !!spot : step === 1 ? bookable : true;

  const footer = (
    <>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex gap-3">
        {step > 0 && (
          <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => setStep((s) => (s - 1) as Step)}>
            {c.back}
          </Button>
        )}
        {step < 2 ? (
          <Button variant="trust" className="flex-1" disabled={!canNext} onClick={() => setStep((s) => (s + 1) as Step)}>
            {c.next}
          </Button>
        ) : (
          <Button variant="trust" className="flex-1" disabled={busy || !spot || !bookable} onClick={send}>
            {busy ? c.sending : c.send}
          </Button>
        )}
      </div>
    </>
  );

  return (
    <BottomSheet title={c.sheetTitle} onClose={onClose} footer={footer}>
      <p className="mb-1 text-sm font-semibold text-muted" aria-live="polite">
        {step + 1} / 3
      </p>
      <h2 className="mb-4 font-display text-2xl font-bold text-indigo dark:text-ink">
        {step === 0 ? c.steps.spot : step === 1 ? c.steps.time : c.steps.checklist}
      </h2>

      {step === 0 && (
        <>
          <p className="mb-4 text-muted">{c.spotIntro}</p>
          {loadFailed ? (
            <ErrorNote>{c.errors.failed}</ErrorNote>
          ) : !spots ? (
            <Spinner />
          ) : spots.length === 0 ? (
            <p className="text-muted">{c.noSpots}</p>
          ) : (
            <ul role="radiogroup" aria-label={c.steps.spot} className="flex flex-col gap-3">
              {spots.map((s) => {
                const on = s.id === spotId;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setSpotId(s.id)}
                      className={cx(
                        "flex w-full items-start gap-3 rounded-3xl bg-card p-4 text-left ring-2 transition-colors",
                        on ? "ring-indigo dark:ring-ink" : "ring-outline",
                      )}
                    >
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-indigo text-cream">
                        <SpotGlyph icon={s.icon} className="size-5" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <span className="font-display text-lg leading-tight font-bold text-indigo dark:text-ink">{s.name}</span>
                        {s.description && <span className="text-sm text-muted">{s.description}</span>}
                        {s.tags.length > 0 && (
                          <span className="flex flex-wrap gap-1.5">
                            {s.tags.map((t) => (
                              <span key={t} className="rounded-full bg-sunk px-2.5 py-1 text-xs font-semibold text-muted">
                                {t}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                      {on && <Check aria-hidden className="mt-1 size-5 shrink-0 text-indigo dark:text-ink" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-bold text-muted">{c.day}</legend>
            <div className="flex flex-wrap gap-2">
              {days.map((d) => (
                <Chip key={d.offset} on={d.offset === dayOffset} onClick={() => setDayOffset(d.offset)}>
                  {d.label}
                </Chip>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-bold text-muted">{c.time}</legend>
            <p className="mb-1 text-sm text-muted">{c.timeHint}</p>
            <div className="flex flex-wrap gap-2">
              {DAYLIGHT_HOURS.map((h) => {
                const hhmm = `${pad(h)}:00`;
                const past = !isBookable(lagosTime(now, dayOffset, hhmm), now);
                return (
                  <Chip
                    key={h}
                    on={!custom && time === hhmm}
                    disabled={past}
                    onClick={() => {
                      setCustom(false);
                      setTime(hhmm);
                    }}
                  >
                    {hourLabel(h)}
                  </Chip>
                );
              })}
              <Chip on={custom} onClick={() => setCustom(true)}>
                {c.otherTime}
              </Chip>
            </div>
            {custom && (
              <input
                type="time"
                aria-label={c.otherTime}
                value={time ?? ""}
                onChange={(e) => setTime(e.target.value || null)}
                className="mt-1 h-12 w-40 rounded-2xl bg-card px-4 font-semibold ring-2 ring-outline"
              />
            )}
          </fieldset>

          {startsAt && !bookable && <p role="alert" className="text-sm font-semibold text-indigo dark:text-ink">{c.tooSoon}</p>}
          {late && <p role="status" className="rounded-2xl bg-sunk px-4 py-3 text-sm text-muted">{c.lateNote}</p>}
        </div>
      )}

      {step === 2 && spot && startsAt && (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-3 rounded-3xl bg-card p-4 font-bold ring-2 ring-outline">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-indigo text-cream">
              <SpotGlyph icon={spot.icon} className="size-5" />
            </span>
            <span className="min-w-0">
              {spot.name}
              <span className="block text-sm font-semibold text-muted">{formatPlanTime(startsAt)}</span>
            </span>
          </p>
          <p className="text-muted">{c.checklistIntro}</p>
          <ul className="flex flex-col gap-1">
            {c.checklist.map((item, i) => (
              <li key={item}>
                <label className="flex min-h-12 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={ticked[i]}
                    onChange={() => setTicked((cur) => cur.map((v, j) => (j === i ? !v : v)))}
                    className="size-6 shrink-0 accent-indigo"
                  />
                  <span>{item}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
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
      className={cx(
        "min-h-11 rounded-full px-4 text-sm font-bold ring-2 transition-colors disabled:opacity-40",
        on ? "bg-indigo text-cream ring-indigo" : "bg-card text-indigo ring-outline dark:text-ink",
      )}
    >
      {children}
    </button>
  );
}
