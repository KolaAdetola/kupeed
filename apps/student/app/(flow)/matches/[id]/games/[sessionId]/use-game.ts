"use client";

import { useCallback, useEffect, useState } from "react";
import { getGame, getMyMatches, type GameSession, type MatchSummary } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

export type GameLoad = "loading" | "ready" | "ended" | "error";

/**
 * One game, live. Loads the session (my own hidden bits included, never the other person's) and
 * listens for changes, so a move or an answer shows up the moment it happens.
 */
export function useGame(matchId: string, sessionId: string) {
  const [status, setStatus] = useState<GameLoad>("loading");
  const [me, setMe] = useState<string | null>(null);
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [session, setSession] = useState<GameSession | null>(null);

  const refetch = useCallback(async () => {
    try {
      const g = await getGame(getSupabase(), sessionId);
      if (g) setSession(g);
    } catch {
      /* keep what's on screen */
    }
  }, [sessionId]);

  const load = useCallback(async () => {
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getUser();
      if (!data.user) throw new Error("Signed out");
      setMe(data.user.id);
      const found = (await getMyMatches(sb)).find((m) => m.match_id === matchId) ?? null;
      const g = found ? await getGame(sb, sessionId) : null;
      if (!found || !g || g.match_id !== matchId) return setStatus("ended"); // unmatched, expired or not yours
      setMatch(found);
      setSession(g);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [matchId, sessionId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  useEffect(() => {
    const sb = getSupabase();
    const channel = sb
      .channel(`game:${sessionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_sessions", filter: `id=eq.${sessionId}` }, () => {
        refetch();
      })
      .subscribe((s) => {
        if (s === "SUBSCRIBED") refetch(); // catch anything missed while reconnecting
      });
    return () => {
      sb.removeChannel(channel);
    };
  }, [sessionId, refetch]);

  return { status, me, match, session, setSession, retry: () => { setStatus("loading"); load(); } };
}
