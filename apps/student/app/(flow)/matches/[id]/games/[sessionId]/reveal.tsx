"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { copy, firstDisagreement, getProfileCard, inviteGame, totState, type GameSession, type Photo, type ProfileCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { PhotoCircle } from "@/components/games/avatar";
import { gameError, leaveDraft } from "@/components/games/helpers";
import { topicText } from "@campus/shared";
import { Button, ErrorNote, cx } from "@/components/ui";

const c = copy.games.tot.reveal;
const CONFETTI_COLORS = ["#FF6B57", "#FFC94D", "#2EC4A6"]; // coral, sunny, mint (same as the match celebration)

/**
 * 9c: the reveal. Both photos, a one-time confetti burst, how many answers matched, and every question: a mint
 * check where you agreed, both answers (highlighted) where you didn't. Kind, never a score to win or lose.
 */
export function Reveal({ session, meId, other, matchId }: { session: GameSession; meId: string; other: ProfileCard; matchId: string }) {
  const router = useRouter();
  const st = totState(session);
  const reveal = st.reveal;
  const [myPhoto, setMyPhoto] = useState<Photo | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fired = useRef(false);

  useEffect(() => {
    getProfileCard(getSupabase(), meId).then((card) => setMyPhoto(card.photos[0]), () => {});
  }, [meId]);

  // One burst, and none at all with "reduce motion" on.
  useEffect(() => {
    if (fired.current || !reveal) return;
    fired.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    import("canvas-confetti").then(({ default: confetti }) => {
      confetti({ particleCount: 70, spread: 75, startVelocity: 32, origin: { y: 0.25 }, colors: CONFETTI_COLORS, disableForReducedMotion: true });
    });
  }, [reveal]);

  if (!reveal) return null;
  const otherId = Object.keys(reveal.answers).find((i) => i !== meId) ?? "";
  const mine = reveal.answers[meId] ?? [];
  const theirs = reveal.answers[otherId] ?? [];
  const initial = other.first_name.charAt(0).toUpperCase();
  const dis = firstDisagreement(session, meId);
  const label = (qi: number, choice: 0 | 1) => (choice === 0 ? st.questions[qi].a : st.questions[qi].b);

  function talk() {
    if (dis) leaveDraft(matchId, topicText(dis.question, dis.mine));
    router.replace(`/matches/${matchId}`);
  }

  async function another() {
    setBusy(true);
    setError(null);
    try {
      await inviteGame(getSupabase(), matchId, "this_or_that");
      router.replace(`/matches/${matchId}`);
    } catch (e) {
      setError(gameError(e));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto pt-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex items-center" aria-label={copy.games.reveal.photos}>
          <PhotoCircle photo={myPhoto} className="size-24 ring-4 ring-cream" />
          <PhotoCircle photo={other.photos[0]} className="-ml-5 size-24 ring-4 ring-cream" />
        </div>
        <h2 className="font-display text-5xl leading-none font-bold">{c.outOf(reveal.matches)}</h2>
        <p className="text-cream/90">{c.line(other.first_name, reveal.matches)}</p>
      </div>

      <ul className="flex flex-col gap-2">
        {st.questions.map((q, i) => {
          const agreed = mine[i] === theirs[i];
          return (
            <li
              key={q.id}
              className={cx(
                "flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-ink-fixed",
                agreed ? "bg-white" : "bg-sunny-tint ring-2 ring-sunny",
              )}
            >
              <span className="min-w-0 flex-1 text-sm font-semibold">{q.question}</span>
              {agreed ? (
                <span className="flex shrink-0 items-center gap-2">
                  <Chip>{label(i, mine[i])}</Chip>
                  <span className="flex size-6 items-center justify-center rounded-full bg-mint" aria-label={c.agreed}>
                    <Check aria-hidden className="size-4" />
                  </span>
                </span>
              ) : (
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  <Chip>
                    {c.you}: {label(i, mine[i])}
                  </Chip>
                  <Chip>
                    {initial}: {label(i, theirs[i])}
                  </Chip>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-auto flex flex-col items-center gap-3 pt-2">
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button onClick={talk}>{dis ? c.talk(`the ${label(st.questions.indexOf(dis.question), dis.theirs)} thing`) : c.talkGeneric}</Button>
        <button type="button" disabled={busy} onClick={another} className="min-h-11 font-bold text-cream underline underline-offset-4 disabled:opacity-60">
          {c.another}
        </button>
      </div>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-coral-tint px-2 py-0.5 text-xs font-bold whitespace-nowrap">{children}</span>;
}
