"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CHAT_PAGE_SIZE,
  RpcError,
  clearReaction,
  getMatchGames,
  getChat,
  getMatchMeetups,
  loadMessage,
  loadMessages,
  loadMessagesByIds,
  loadReactions,
  markRead,
  sendStarter,
  sendSticker,
  sendText,
  setReaction,
  type ChatMessage,
  type ChatReaction,
  type ConversationStarter,
  type GameSession,
  type ChatInfo,
  type MeetupPlan,
} from "@campus/shared";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { requestSignedUrls } from "@/lib/use-signed-urls";

export type ChatStatus = "loading" | "ready" | "ended" | "error";
/** What went wrong when sending, so the screen can show the right words. */
export type SendProblem = "ended" | "failed";

/** Adds new messages and updates existing ones by id, keeping time order. */
function merge(list: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, { ...byId.get(m.id), ...m });
  return [...byId.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

function sameReaction(a: Pick<ChatReaction, "message_id" | "user_id">, b: Pick<ChatReaction, "message_id" | "user_id">) {
  return a.message_id === b.message_id && a.user_id === b.user_id;
}

export function useChat(matchId: string) {
  const [status, setStatus] = useState<ChatStatus>("loading");
  const [me, setMe] = useState<string | null>(null);
  const [match, setMatch] = useState<ChatInfo | null>(null);
  // A past chat (the match ended): it can be read, reported or deleted for yourself, but nothing can be sent or changed.
  const ended = match?.ended ?? false;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Messages that are quoted by a reply but sit before the loaded page. null = looked, couldn't be found.
  const [quoted, setQuoted] = useState<Record<string, ChatMessage | null>>({});
  // Messages that were already there when the chat opened (or were loaded as older history).
  // Only messages NOT in here are new arrivals, and only those get the pop-in animation.
  const [settledIds, setSettledIds] = useState<ReadonlySet<string>>(() => new Set());
  const [peerTyping, setPeerTyping] = useState(false);
  // Meetup plans in this chat, for the invite cards.
  const [plans, setPlans] = useState<MeetupPlan[]>([]);
  // Games in this chat, for the game cards.
  const [games, setGames] = useState<GameSession[]>([]);

  const meRef = useRef<string | null>(null);
  const knownIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    knownIds.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  // Fetch the original of any reply whose original we haven't loaded.
  useEffect(() => {
    const have = new Set([...messages.map((m) => m.id), ...Object.keys(quoted)]);
    const missing = [...new Set(messages.map((m) => m.reply_to).filter((id): id is string => !!id && !have.has(id)))];
    if (missing.length === 0) return;
    let cancelled = false;
    loadMessagesByIds(getSupabase(), matchId, missing)
      .then((found) => {
        if (cancelled) return;
        const byId = new Map(found.map((m) => [m.id, m]));
        setQuoted((cur) => ({ ...cur, ...Object.fromEntries(missing.map((id) => [id, byId.get(id) ?? null])) }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [messages, quoted, matchId]);

  /** The message a reply is answering, from what's loaded or fetched on demand. */
  const findQuoted = useCallback(
    (id: string | null): ChatMessage | null => (id ? (messages.find((m) => m.id === id) ?? quoted[id] ?? null) : null),
    [messages, quoted],
  );

  /** Tell the other person's messages they've been read, but only while this tab is actually showing. */
  const markSeen = useCallback(() => {
    if (document.visibilityState === "visible") markRead(getSupabase(), matchId).catch(() => {});
  }, [matchId]);

  const refreshPlans = useCallback(async () => {
    try {
      setPlans(await getMatchMeetups(getSupabase(), matchId));
    } catch {
      /* the cards keep what they had; a missing migration just means no plans */
    }
  }, [matchId]);

  const refreshGames = useCallback(async () => {
    try {
      setGames(await getMatchGames(getSupabase(), matchId));
    } catch {
      /* the cards keep what they had; a missing migration just means no games */
    }
  }, [matchId]);

  /** Put one session (for example the answer to an invite) in place without waiting for Realtime. */
  const upsertGame = useCallback((g: GameSession) => {
    setGames((cur) => [...cur.filter((x) => x.id !== g.id), g].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)));
  }, []);

  const load = useCallback(async () => {
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getUser();
      if (!data.user) throw new Error("Signed out");
      meRef.current = data.user.id;
      setMe(data.user.id);

      const found = await getChat(sb, matchId);
      if (!found) {
        setStatus("ended"); // deleted for you, removed by a block, or not yours: all look the same from here
        return;
      }
      requestSignedUrls([found.other.photos[0]?.thumb ?? found.other.photos[0]?.path]);
      setMatch(found);

      const page = await loadMessages(sb, matchId);
      setMessages(page);
      setSettledIds(new Set(page.map((m) => m.id)));
      setHasMore(page.length === CHAT_PAGE_SIZE);
      setReactions(await loadReactions(sb, page.map((m) => m.id)));
      refreshPlans();
      refreshGames();
      setStatus("ready");
      if (!found.ended) markSeen();
    } catch {
      setStatus("error");
    }
  }, [matchId, markSeen, refreshPlans, refreshGames]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load]);

  // Live updates. Row-level security means we only ever hear about our own conversations.
  useEffect(() => {
    const sb = getSupabase();
    const msgFilter = { schema: "public", table: "messages", filter: `match_id=eq.${matchId}` } as const;

    const channel = sb
      .channel(`chat:${matchId}`)
      .on("postgres_changes", { event: "INSERT", ...msgFilter }, (p) => {
        // The event is only a signal: it carries no message text (that is encrypted). The words are fetched
        // through get_message, which checks we're in the chat. Our own messages are already here from the send.
        const signal = p.new as Pick<ChatMessage, "id" | "kind" | "sender_id">;
        if (signal.kind === "meetup") refreshPlans();
        if (signal.kind === "game_invite" || signal.kind === "game_result") refreshGames();
        if (signal.sender_id !== meRef.current) {
          setPeerTyping(false); // their message arrived, so they're no longer typing it
        }
        if (knownIds.current.has(signal.id)) return;
        loadMessage(sb, signal.id)
          .then((m) => {
            setMessages((cur) => merge(cur, [m]));
            if (m.sender_id !== meRef.current) markSeen();
          })
          .catch(() => {
            // Missed it (a blip): fetch the newest page, which is what a reconnect does too.
            loadMessages(sb, matchId)
              .then((page) => setMessages((cur) => merge(cur, page)))
              .catch(() => {});
          });
      })
      .on("postgres_changes", { event: "UPDATE", ...msgFilter }, (p) => {
        // A read receipt. Only the read time is taken from the event, so the text already shown is never replaced.
        const u = p.new as Pick<ChatMessage, "id" | "read_at">;
        setMessages((cur) => cur.map((x) => (x.id === u.id ? { ...x, read_at: u.read_at ?? x.read_at } : x)));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${matchId}` }, () => {
        // Ended (it becomes a past chat, or disappears for someone who was blocked) or re-opened: ask the server which.
        getChat(sb, matchId)
          .then((info) => {
            if (!info) setStatus("ended");
            else setMatch(info);
          })
          .catch(() => {});
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "meetup_plans", filter: `match_id=eq.${matchId}` }, () => {
        refreshPlans(); // accepted, declined or cancelled by the other person
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "game_sessions", filter: `match_id=eq.${matchId}` }, () => {
        refreshGames(); // a move, an answer to an invite, or the end of a game
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions" }, (p) => {
        // Not filterable by match, so ignore reactions to messages from other chats.
        if (p.eventType === "DELETE") {
          const old = p.old as Partial<ChatReaction>;
          if (old.message_id && old.user_id) {
            setReactions((cur) => cur.filter((r) => !sameReaction(r, old as ChatReaction)));
          }
          return;
        }
        const r = p.new as ChatReaction;
        if (!knownIds.current.has(r.message_id)) return;
        setReactions((cur) => [...cur.filter((x) => !sameReaction(x, r)), r]);
      })
      .subscribe((s) => {
        // After a dropped connection (phone sleeps, bad signal) fetch anything we missed.
        if (s === "SUBSCRIBED") {
          loadMessages(sb, matchId)
            .then((page) => setMessages((cur) => merge(cur, page)))
            .catch(() => {});
        }
      });

    const onVisible = () => document.visibilityState === "visible" && markSeen();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sb.removeChannel(channel);
    };
  }, [matchId, markSeen, refreshPlans, refreshGames]);

  // "Typing…" is a private broadcast channel: nothing is stored, and no message text is ever sent on it.
  // It only works once the typing policies in 20261108000000_typing_realtime.sql are applied; until
  // then joining the channel simply fails and the indicator never shows, with chat unaffected.
  const typingChannel = useRef<RealtimeChannel | null>(null);
  const typingReady = useRef(false);
  const lastTypingSent = useRef(0);

  useEffect(() => {
    const sb = getSupabase();
    let cancelled = false;
    let hideTimer: number | undefined;

    (async () => {
      await sb.realtime.setAuth().catch(() => {}); // private channels are authorised with the signed-in session
      if (cancelled) return;
      const channel = sb
        .channel(`typing:${matchId}`, { config: { private: true, broadcast: { self: false } } })
        .on("broadcast", { event: "typing" }, (p) => {
          if (p.payload?.from === meRef.current) return;
          setPeerTyping(true);
          window.clearTimeout(hideTimer);
          hideTimer = window.setTimeout(() => setPeerTyping(false), 3500); // no news for a moment = they stopped
        })
        .subscribe((status) => {
          typingReady.current = status === "SUBSCRIBED";
        });
      typingChannel.current = channel;
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(hideTimer);
      typingReady.current = false;
      const channel = typingChannel.current;
      typingChannel.current = null;
      if (channel) sb.removeChannel(channel);
    };
  }, [matchId]);

  /** Tells the other person we're typing. Sent at most every 2.5 seconds, and only if the channel is up. */
  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (!typingReady.current || now - lastTypingSent.current < 2500) return;
    lastTypingSent.current = now;
    typingChannel.current?.send({ type: "broadcast", event: "typing", payload: { from: meRef.current } });
  }, []);

  const loadEarlier = useCallback(async () => {
    const oldest = messages[0]?.created_at;
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    try {
      const sb = getSupabase();
      const page = await loadMessages(sb, matchId, oldest);
      setMessages((cur) => merge(cur, page));
      setSettledIds((cur) => new Set([...cur, ...page.map((m) => m.id)])); // older history doesn't pop in
      setHasMore(page.length === CHAT_PAGE_SIZE);
      const more = await loadReactions(sb, page.map((m) => m.id));
      setReactions((cur) => [...cur.filter((r) => !more.some((x) => sameReaction(x, r))), ...more]);
    } catch {
      /* the button stays, so they can try again */
    } finally {
      setLoadingMore(false);
    }
  }, [matchId, messages, loadingMore]);

  async function send(make: (sb: ReturnType<typeof getSupabase>) => Promise<ChatMessage>): Promise<SendProblem | null> {
    if (!meRef.current) return "failed";
    try {
      const sent = await make(getSupabase());
      setMessages((cur) => merge(cur, [sent]));
      return null;
    } catch (e) {
      // A policy rejection means the match ended or the account can't send right now.
      if (e instanceof RpcError && (e.code === "42501" || e.code === "P0002" || /row-level security/i.test(e.message))) return "ended";
      return "failed";
    }
  }

  const sendMessage = (body: string, replyTo?: string | null) => send((sb) => sendText(sb, matchId, body, replyTo));
  const sendStickerMessage = (slug: string, replyTo?: string | null) =>
    send((sb) => sendSticker(sb, matchId, slug, replyTo));
  const sendStarterMessage = (starter: ConversationStarter, replyTo?: string | null) =>
    send((sb) => sendStarter(sb, matchId, starter, replyTo));

  /** Tap a reaction to set it, tap it again to take it back. Updates instantly, rolls back if it fails. */
  async function toggleReaction(messageId: string, sticker: string) {
    const uid = meRef.current;
    if (!uid) return;
    const sb = getSupabase();
    const mine = reactions.find((r) => r.message_id === messageId && r.user_id === uid);
    const before = reactions;
    try {
      if (mine?.sticker === sticker) {
        setReactions((cur) => cur.filter((r) => !sameReaction(r, mine)));
        await clearReaction(sb, messageId, uid);
      } else {
        const next = { message_id: messageId, user_id: uid, sticker };
        setReactions((cur) => [...cur.filter((r) => !sameReaction(r, next)), next]);
        await setReaction(sb, messageId, uid, sticker);
      }
    } catch {
      setReactions(before);
    }
  }

  const retry = () => {
    setStatus("loading");
    load();
  };

  return {
    status,
    me,
    match,
    ended,
    messages,
    settledIds,
    peerTyping,
    notifyTyping,
    plans,
    refreshPlans,
    games,
    upsertGame,
    reactions,
    findQuoted,
    hasMore,
    loadingMore,
    loadEarlier,
    sendMessage,
    sendStickerMessage,
    sendStarterMessage,
    toggleReaction,
    retry,
  };
}
