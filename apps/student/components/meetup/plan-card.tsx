"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
import { cancelMeetup, copy, formatPlanTime, respondMeetup, type MeetupPlan } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, cx } from "@/components/ui";
import { SpotGlyph, meetupError, sharePlanWithFriend } from "./helpers";

const c = copy.meetup;

/**
 * The invite card in the chat. It shows the place, the day and time and where the plan stands, and offers
 * what each person can do next. Calm on purpose: no confetti, no jokes.
 */
export function PlanCard({
  plan,
  name,
  mine,
  now,
  onChanged,
  onNotice,
}: {
  plan: MeetupPlan;
  /** The other person's first name. */
  name: string;
  /** I sent this invite. */
  mine: boolean;
  /** The current time in ms, kept fresh by the chat, so "passed" and "can still share" stay right. */
  now: number;
  /** Called after a change, so the chat can reload the plan. */
  onChanged: () => void;
  onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState<"accept" | "decline" | "cancel" | "share" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const when = formatPlanTime(plan.starts_at);
  const started = Date.parse(plan.starts_at) <= now;
  const passed = plan.status === "proposed" && started;

  let status: string;
  if (plan.status === "proposed") status = passed ? c.status.passed : mine ? c.status.waitingMine(name) : c.status.invitedYou(name);
  else if (plan.status === "accepted") status = c.status.accepted;
  else if (plan.status === "declined") status = mine ? c.status.declinedMine(name) : c.status.declinedTheirs;
  else if (plan.status === "cancelled") status = c.status.cancelled;
  else status = c.status.done;

  async function act(kind: "accept" | "decline" | "cancel") {
    setBusy(kind);
    setError(null);
    try {
      const sb = getSupabase();
      if (kind === "cancel") await cancelMeetup(sb, plan.id);
      else await respondMeetup(sb, plan.id, kind === "accept");
      onChanged();
    } catch (e) {
      setError(meetupError(e));
      onChanged(); // the plan may have changed under us: show what's true now
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    setBusy("share");
    setError(null);
    try {
      const result = await sharePlanWithFriend(getSupabase(), plan, c.shareText(name, plan.spot.name, when));
      if (result === "copied") onNotice(c.linkCopied);
    } catch (e) {
      setError(meetupError(e));
    } finally {
      setBusy(null);
    }
  }

  // Sharing is only offered while the link would still work (12 hours after the start).
  const canShare = plan.status === "accepted" && Date.parse(plan.starts_at) + 12 * 3600_000 > now;
  const canCancel = (plan.status === "proposed" && !passed) || plan.status === "accepted";
  const open = plan.status === "proposed" || plan.status === "accepted";

  return (
    <li className={cx("flex w-full", mine ? "justify-end" : "justify-start")}>
      <article
        aria-label={c.cardTitle}
        className={cx("flex w-full max-w-[19rem] flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft ring-2 ring-outline", !open && "opacity-80")}
      >
        <header className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-indigo text-cream">
            <SpotGlyph icon={plan.spot.icon} className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="text-xs font-bold tracking-wider text-muted uppercase">{c.cardTitle}</span>
            <h3 className="truncate font-display text-lg leading-tight font-bold text-indigo dark:text-ink">{plan.spot.name}</h3>
          </div>
        </header>

        <p className="font-bold">{when}</p>
        {plan.spot.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {plan.spot.tags.map((t) => (
              <li key={t} className="rounded-full bg-sunk px-2.5 py-1 text-xs font-semibold text-muted">
                {t}
              </li>
            ))}
          </ul>
        )}

        <p role="status" className="text-sm font-semibold text-indigo dark:text-ink">
          {status}
        </p>
        {error && <ErrorNote>{error}</ErrorNote>}

        {plan.status === "proposed" && !mine && !passed && (
          <div className="flex gap-2">
            <Button variant="trust" className="h-12 flex-1 rounded-2xl px-3 text-base" disabled={busy !== null} onClick={() => act("accept")}>
              {c.accept}
            </Button>
            <Button variant="secondary" className="h-12 flex-1 rounded-2xl px-3 text-base" disabled={busy !== null} onClick={() => act("decline")}>
              {c.decline}
            </Button>
          </div>
        )}

        {canShare && (
          <Button variant="trust" className="h-12 rounded-2xl px-3 text-base" disabled={busy !== null} onClick={share}>
            <Share2 aria-hidden className="size-5" />
            {busy === "share" ? c.sharing : c.share}
          </Button>
        )}
        {canShare && <p className="-mt-1 text-xs text-muted">{c.shareHint}</p>}

        {canCancel && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => act("cancel")}
            className="min-h-11 self-start text-sm font-bold text-indigo underline underline-offset-4 disabled:opacity-60 dark:text-ink"
          >
            {busy === "cancel" ? c.cancelling : c.cancel}
          </button>
        )}
      </article>
    </li>
  );
}
