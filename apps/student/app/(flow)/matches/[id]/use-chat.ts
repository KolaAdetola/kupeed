"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CHAT_PAGE_SIZE,
  RpcError,
  clearReaction,
  getMyMatches,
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
  type MatchSummary,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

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
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Messages that are quoted by a reply but sit before the loaded page. null = looked, couldn't be found.
  const [quoted, setQuoted] = useState<Record<string, ChatMessage | null>>({});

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

  const load = useCallback(async () => {
    try {
      const sb = getSupabase();
      const { data } = await sb.auth.getUser();
      if (!data.user) throw new Error("Signed out");
      meRef.current = data.user.id;
      setMe(data.user.id);

      const found = (await getMyMatches(sb)).find((m) => m.match_id === matchId) ?? null;
      if (!found) {
        setStatus("ended"); // unmatched, blocked, expired or not yours: all look the same from here
        return;
      }
      setMatch(found);

      const page = await loadMessages(sb, matchId);
      setMessages(page);
      setHasMore(page.length === CHAT_PAGE_SIZE);
      setReactions(await loadReactions(sb, page.map((m) => m.id)));
      setStatus("ready");
      markSeen();
    } catch {
      setStatus("error");
    }
  }, [matchId, markSeen]);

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
        const m = p.new as ChatMessage;
        setMessages((cur) => merge(cur, [m]));
        if (m.sender_id !== meRef.current) markSeen();
      })
      .on("postgres_changes", { event: "UPDATE", ...msgFilter }, (p) => {
        setMessages((cur) => merge(cur, [p.new as ChatMessage])); // read receipts
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "matches", filter: `id=eq.${matchId}` }, (p) => {
        if ((p.new as { ended_at: string | null }).ended_at) setStatus("ended");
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
  }, [matchId, markSeen]);

  const loadEarlier = useCallback(async () => {
    const oldest = messages[0]?.created_at;
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    try {
      const sb = getSupabase();
      const page = await loadMessages(sb, matchId, oldest);
      setMessages((cur) => merge(cur, page));
      setHasMore(page.length === CHAT_PAGE_SIZE);
      const more = await loadReactions(sb, page.map((m) => m.id));
      setReactions((cur) => [...cur.filter((r) => !more.some((x) => sameReaction(x, r))), ...more]);
    } catch {
      /* the button stays, so they can try again */
    } finally {
      setLoadingMore(false);
    }
  }, [matchId, messages, loadingMore]);

  async function send(make: (sb: ReturnType<typeof getSupabase>, uid: string) => Promise<ChatMessage>): Promise<SendProblem | null> {
    const uid = meRef.current;
    if (!uid) return "failed";
    try {
      const sent = await make(getSupabase(), uid);
      setMessages((cur) => merge(cur, [sent]));
      return null;
    } catch (e) {
      // A policy rejection means the match ended or the account can't send right now.
      if (e instanceof RpcError && (e.code === "42501" || /row-level security/i.test(e.message))) return "ended";
      return "failed";
    }
  }

  const sendMessage = (body: string, replyTo?: string | null) => send((sb, uid) => sendText(sb, matchId, uid, body, replyTo));
  const sendStickerMessage = (slug: string, replyTo?: string | null) =>
    send((sb, uid) => sendSticker(sb, matchId, uid, slug, replyTo));
  const sendStarterMessage = (starter: ConversationStarter, replyTo?: string | null) =>
    send((sb, uid) => sendStarter(sb, matchId, uid, starter, replyTo));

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
    messages,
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
