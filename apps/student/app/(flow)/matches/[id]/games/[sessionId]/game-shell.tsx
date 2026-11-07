"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, X } from "lucide-react";
import { copy, quitGame } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Button, ErrorNote, cx } from "@/components/ui";
import { gameError } from "@/components/games/helpers";

const c = copy.games.screen;

/**
 * The frame every game screen shares: back and quit buttons, a title, and the "quit?" check. Quitting ends the game for
 * both people and costs nothing. `dark` is the indigo reveal screen, which only has a way back to the chat.
 */
export function GameShell({
  matchId,
  sessionId,
  title,
  canQuit,
  dark = false,
  children,
}: {
  matchId: string;
  sessionId: string;
  title: string;
  canQuit: boolean;
  dark?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leave = () => router.replace(`/matches/${matchId}`);

  async function quit() {
    setBusy(true);
    setError(null);
    try {
      await quitGame(getSupabase(), sessionId);
      leave();
    } catch (e) {
      setError(gameError(e));
      setBusy(false);
    }
  }

  const round = cx(
    "flex size-11 shrink-0 items-center justify-center rounded-full shadow-soft",
    dark ? "bg-white/15 text-cream" : "bg-card text-indigo dark:text-ink",
  );

  return (
    <div className={cx("fixed inset-0 z-30 flex flex-col", dark ? "bg-indigo text-cream" : "bg-surface")}>
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <header className="flex items-center justify-between gap-3">
          <button type="button" aria-label={c.back} onClick={leave} className={round}>
            <ArrowLeft aria-hidden className="size-5" />
          </button>
          <h1 className={cx("font-display text-lg font-bold", dark ? "text-cream" : "text-indigo dark:text-ink")}>{title}</h1>
          {canQuit ? (
            <button type="button" aria-label={c.quit} aria-haspopup="dialog" onClick={() => setAsking(true)} className={round}>
              <X aria-hidden className="size-5" />
            </button>
          ) : (
            <span className="size-11" aria-hidden />
          )}
        </header>
        {children}
      </div>

      {asking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-indigo-deep/60 p-4">
          <div role="alertdialog" aria-modal="true" aria-labelledby="quit-title" aria-describedby="quit-body" className="flex w-full max-w-sm flex-col gap-4 rounded-3xl bg-surface p-6 text-ink shadow-lifted">
            <h2 id="quit-title" className="font-display text-xl font-bold text-indigo dark:text-ink">{c.quitConfirmTitle}</h2>
            <p id="quit-body" className="text-muted">{c.quitConfirmBody}</p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div className="flex flex-col gap-2">
              <Button variant="trust" disabled={busy} onClick={quit}>{c.quitYes}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setAsking(false)}>{c.quitNo}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
