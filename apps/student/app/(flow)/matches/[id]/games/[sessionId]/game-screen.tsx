"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { copy } from "@campus/shared";
import { Button, ErrorNote, Spinner, buttonClass } from "@/components/ui";
import { GameShell } from "./game-shell";
import { ThisOrThat } from "./this-or-that";
import { TwoTruths } from "./two-truths";
import { Reveal } from "./reveal";
import { useGame } from "./use-game";

const c = copy.games.screen;

/** Opens the right screen for the game in this link. Tic-tac-toe lives in the chat card, so it just goes back. */
export function GameScreen({ matchId, sessionId }: { matchId: string; sessionId: string }) {
  const g = useGame(matchId, sessionId);
  const { session, me, match } = g;

  const backToChat = (
    <Link href={`/matches/${matchId}`} className={buttonClass("trust")}>
      {c.endedAction}
    </Link>
  );

  if (g.status === "loading") return <div className="fixed inset-0 z-30 bg-surface"><Spinner /></div>;
  if (g.status === "error") {
    return (
      <div className="fixed inset-0 z-30 flex flex-col gap-4 bg-surface p-5">
        <ErrorNote>{c.loadFailed}</ErrorNote>
        <Button onClick={g.retry}>{c.retry}</Button>
      </div>
    );
  }
  if (g.status === "ended" || !session || !me || !match) {
    return (
      <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-surface p-8 text-center">
        <MessageCircle aria-hidden className="size-10 text-muted" />
        <p className="text-muted">{c.ended}</p>
        {backToChat}
      </div>
    );
  }

  const finished = session.status === "finished";
  const open = session.status === "active";
  const other = match.other;

  if (session.game_type === "this_or_that" && finished) {
    return (
      <GameShell matchId={matchId} sessionId={sessionId} title={copy.games.names.this_or_that} canQuit={false} dark>
        <Reveal session={session} meId={me} other={other} matchId={matchId} />
      </GameShell>
    );
  }

  // A finished Two Truths still shows its last reveal; everything else that isn't open has nothing more to show.
  if (!open && !(finished && session.game_type === "two_truths")) {
    // A game that was quit, declined or has expired, or one that doesn't have a screen of its own.
    return (
      <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-surface p-8 text-center">
        <MessageCircle aria-hidden className="size-10 text-muted" />
        <p className="text-muted">{c.ended}</p>
        {backToChat}
      </div>
    );
  }

  return (
    <GameShell matchId={matchId} sessionId={sessionId} title={copy.games.names[session.game_type]} canQuit={open}>
      {session.game_type === "this_or_that" && <ThisOrThat session={session} meId={me} other={other} onUpdate={g.setSession} />}
      {session.game_type === "two_truths" && <TwoTruths session={session} meId={me} other={other} matchId={matchId} onUpdate={g.setSession} />}
      {session.game_type === "tic_tac_toe" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <p className="text-muted">{copy.games.card.yourTurn}</p>
          {backToChat}
        </div>
      )}
    </GameShell>
  );
}
