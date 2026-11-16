"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BadgeCheck, CalendarHeart, Lock, MessageCircle, Shield } from "lucide-react";
import { copy, getProfileCard, type ChatMessage, type ConversationStarter } from "@campus/shared";
import { usePhotoViewer } from "@/components/photo-viewer/photo-viewer";
import { getSupabase } from "@/lib/supabase/client";
import { ProfilePhoto } from "@/components/profile-photo";
import { Button, ErrorNote, Spinner, buttonClass, cx } from "@/components/ui";
import { Composer } from "./composer";
import { MessageBubble } from "./message-bubble";
import { snippetOf } from "./quote";
import { usePose } from "@/lib/motion";
import { TypingDots } from "@/components/typing-dots";
import { PlanCard } from "@/components/meetup/plan-card";
import { useToast } from "@/components/toast";
import { GameCard, GameResultCard } from "@/components/games/game-card";
import { CoupleCard } from "@/components/couples/couple-card";
import { isOpen, type GameType } from "@campus/shared";
import { takeDraft } from "@/components/games/helpers";
import { useChat } from "./use-chat";
import dynamic from "next/dynamic";

// Loaded the first time it's opened, so it isn't part of this page's first download.
const SafetySheet = dynamic(() => import("./safety-sheet").then((m) => m.SafetySheet), { ssr: false });
const PlanSheet = dynamic(() => import("@/components/meetup/plan-sheet").then((m) => m.PlanSheet), { ssr: false });
const PlaySheet = dynamic(() => import("@/components/games/play-sheet").then((m) => m.PlaySheet), { ssr: false });

const c = copy.chat;
const GROUP_GAP_MS = 5 * 60 * 1000;

export function ChatRoom({ matchId }: { matchId: string }) {
  const router = useRouter();
  const chat = useChat(matchId);
  const { match, messages, me, ended } = chat;
  const { pose } = usePose();
  const viewer = usePhotoViewer(match?.other.first_name ?? "");
  /** The header avatar opens their photos. The chat only knows the main one, so the rest load in once it's open. */
  function openPhotos(el: HTMLElement) {
    if (!match?.other.photos.length) return;
    viewer.open(match.other.photos, 0, el);
    if (!ended) {
      getProfileCard(getSupabase(), match.other.user_id)
        .then((full) => full?.photos?.length && viewer.update(full.photos))
        .catch(() => {});
    }
  }
  const avatar = match ? (
    match.other.photos.length ? (
      <button
        type="button"
        aria-label={copy.photoViewer.open(match.other.first_name)}
        aria-haspopup="dialog"
        onClick={(e) => openPhotos(e.currentTarget)}
        className="shrink-0 rounded-full"
      >
        <ProfilePhoto photo={match.other.photos[0]} className="size-12 rounded-full" />
      </button>
    ) : (
      <ProfilePhoto photo={match.other.photos[0]} className="size-12 rounded-full" />
    )
  ) : null;
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [planning, setPlanning] = useState(false);
  const [playing, setPlaying] = useState(false);
  // A suggested opener left by a game ("Talk about the 8am thing"). It goes in the chat box, not into the chat.
  const [prefill, setPrefill] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once when the chat opens
    setPrefill(takeDraft(matchId));
  }, [matchId]);
  const toast = useToast(4200);
  // A clock for the plan cards, so an invite that has passed stops offering Accept.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);


  // Keep the newest message in view, unless the student has scrolled up to read older ones.
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const restoreFrom = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (restoreFrom.current !== null) {
      el.scrollTop = el.scrollHeight - restoreFrom.current; // keep the same message under the thumb
      restoreFrom.current = null;
    } else if (stickToBottom.current || messages[messages.length - 1]?.sender_id === me) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, me, chat.peerTyping]);

  const leave = () => router.replace("/matches");

  /** Scroll to the original of a reply and flash it, so it's easy to spot. */
  function jumpTo(id: string) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return; // not loaded: the quote still shows its text
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    el.classList.add("bg-sunny-tint");
    window.setTimeout(() => el.classList.remove("bg-sunny-tint"), 1200);
  }

  // Each send clears the reply only if it actually went through.
  const withReply = <A extends unknown[]>(send: (...args: [...A, string | null]) => Promise<"ended" | "failed" | null>) =>
    async (...args: A) => {
      const result = await send(...args, replyTo?.id ?? null);
      if (!result) setReplyTo(null);
      return result;
    };

  const header = (
    <header className="flex items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
      <Link
        href="/matches"
        aria-label={c.back}
        className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      {match && (
        <>
          {ended ? (
            // A past chat: their profile isn't open to you any more, so the header is just their name.
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {avatar}
              <h1 className="flex min-w-0 flex-1 items-center gap-1.5 font-display text-xl font-bold text-indigo dark:text-ink">
                <span className="truncate">{match.other.first_name}</span>
              </h1>
            </div>
          ) : (
            /* The photo opens their photos full screen; the name opens their full profile and banner. */
            <div className="flex min-w-0 flex-1 items-center gap-3">
            {avatar}
            <Link
              href={`/matches/${matchId}/profile`}
              aria-label={copy.profileView.openProfile(match.other.first_name)}
              className="flex min-h-12 min-w-0 flex-1 items-center"
            >
              <h1 className="flex min-w-0 flex-1 items-center gap-1.5 font-display text-xl font-bold text-indigo dark:text-ink">
                <span className="truncate">{match.other.first_name}</span>
                {match.other.verified && <BadgeCheck aria-label={c.verified} className="size-5 shrink-0 fill-mint text-ink-fixed" />}
              </h1>
            </Link>
            </div>
          )}
          {chat.status === "ready" && (
            <button
              type="button"
              aria-label={c.menu}
              aria-haspopup="dialog"
              onClick={() => setSafetyOpen(true)}
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
            >
              <Shield aria-hidden className="size-5" />
            </button>
          )}
        </>
      )}
    </header>
  );

  // The last message I sent is the one that can show "Seen".
  const lastMineId = [...messages].reverse().find((m) => m.sender_id === me)?.id;
  const lastMine = messages.find((m) => m.id === lastMineId);

  let body;
  if (chat.status === "loading") {
    body = <Spinner label={c.loading} />;
  } else if (chat.status === "error") {
    body = (
      <div className="flex flex-col gap-4 p-5">
        <ErrorNote>{c.loadFailed}</ErrorNote>
        <Button onClick={chat.retry}>{c.retry}</Button>
      </div>
    );
  } else if (chat.status === "ended" || !match || !me) {
    body = (
      <div className="flex flex-col items-center gap-4 p-8 text-center">
        <MessageCircle aria-hidden className="size-10 text-muted" />
        <h2 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.ended.title}</h2>
        <p className="text-muted">{c.ended.body}</p>
        <Link href="/matches" className={buttonClass("trust")}>
          {c.back}
        </Link>
      </div>
    );
  } else {
    body = (
      <>
        <div
          ref={listRef}
          role="log"
          aria-label={match.other.first_name}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          }}
          className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-4 py-2"
        >
          {chat.hasMore && (
            <button
              type="button"
              disabled={chat.loadingMore}
              onClick={() => {
                restoreFrom.current = listRef.current?.scrollHeight ?? null;
                chat.loadEarlier();
              }}
              className="mx-auto mb-2 min-h-11 rounded-full bg-card px-4 text-sm font-bold text-indigo shadow-soft dark:text-ink"
            >
              {chat.loadingMore ? c.loadingEarlier : c.loadEarlier}
            </button>
          )}

          {messages.length === 0 ? (
            <div className="m-auto flex max-w-xs flex-col items-center gap-2 py-10 text-center">
              <span aria-hidden className="text-5xl">
                👋
              </span>
              <h2 className="font-display text-2xl font-bold text-indigo dark:text-ink">{c.empty.title(match.other.first_name)}</h2>
              <p className="text-muted">{c.empty.body}</p>
            </div>
          ) : (
            // In a past chat every button in the list (reactions, plan, game and couple cards) is disabled by this one fieldset.
            // Unlike `inert`, disabled buttons stay readable for screen readers. The server refuses any change anyway.
            <fieldset disabled={ended} className="m-0 min-w-0 border-0 p-0">
            <ul className="flex flex-col gap-1.5">
              {messages.map((m, i) => {
                const next = messages[i + 1];
                const endsGroup =
                  !next || next.sender_id !== m.sender_id || Date.parse(next.created_at) - Date.parse(m.created_at) > GROUP_GAP_MS;
                if (m.kind === "meetup") {
                  const plan = chat.plans.find((p) => p.id === m.plan_id);
                  // The plan loads a moment after the message does: show nothing until we have it.
                  return plan ? (
                    <PlanCard key={m.id} plan={plan} name={match.other.first_name} mine={m.sender_id === me} now={now} onChanged={chat.refreshPlans} onNotice={toast.show} />
                  ) : null;
                }
                if (m.kind === "couple_request" && m.couple_id) {
                  return <CoupleCard key={m.id} coupleId={m.couple_id} meId={me} name={match.other.first_name} matchId={matchId} />;
                }
                if (m.kind === "game_invite" || m.kind === "game_result") {
                  const game = chat.games.find((g) => g.id === m.game_session_id);
                  if (m.kind === "game_invite") {
                    // The invite message becomes the live card for its game. It shows once the game has loaded.
                    return game ? <GameCard key={m.id} session={game} meId={me} name={match.other.first_name} onUpdate={chat.upsertGame} /> : null;
                  }
                  return <GameResultCard key={m.id} session={game} text={m.body ?? ""} mine={m.sender_id === me} />;
                }
                return (
                  <MessageBubble
                    key={m.id}
                    message={m}
                    mine={m.sender_id === me}
                    name={match.other.first_name}
                    meId={me}
                    reactions={chat.reactions.filter((r) => r.message_id === m.id)}
                    showTime={endsGroup}
                    seen={m.id === lastMineId && lastMine?.read_at != null}
                    popIn={!chat.settledIds.has(m.id)}
                    quoted={chat.findQuoted(m.reply_to)}
                    onReact={(slug) => chat.toggleReaction(m.id, slug)}
                    onReply={() => setReplyTo(m)}
                    onJump={jumpTo}
                    readOnly={ended}
                  />
                );
              })}
            </ul>
            </fieldset>
          )}

          <AnimatePresence>
            {chat.peerTyping && (
              <motion.div
                key="typing"
                initial={{ opacity: 0, ...pose({ scale: 0.9, y: 6 }, { scale: 1, y: 0 }) }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, ...pose({ scale: 0.9 }, { scale: 1 }) }}
                transition={{ duration: 0.16 }}
                style={{ transformOrigin: "bottom left" }}
              >
                <TypingDots name={match.other.first_name} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {ended ? (
          // Read-only: no composer, no plans, no games. Calm wording, nothing about who ended it.
          <div role="status" className="mx-4 mt-1 mb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-1 rounded-3xl bg-sunk p-4 text-center">
            <p className="font-bold">{c.pastBanner}</p>
            <p className="text-sm text-muted">{c.pastBannerBody}</p>
          </div>
        ) : (
        <>
        <div className="px-4 pb-1">
          <button
            type="button"
            onClick={() => setPlanning(true)}
            className="flex min-h-11 items-center gap-2 rounded-full bg-card px-4 text-sm font-bold text-indigo shadow-soft dark:text-ink"
          >
            <CalendarHeart aria-hidden className="size-4" />
            {copy.meetup.planButton}
          </button>
        </div>
        <Composer
          onTyping={chat.notifyTyping}
          prefill={prefill}
          onPlay={() => setPlaying(true)}
          onPrefillUsed={() => setPrefill(null)}
          trayOpenByDefault={messages.length === 0}
          onSendText={withReply((body: string, reply) => chat.sendMessage(body, reply))}
          onSendSticker={withReply((slug: string, reply) => chat.sendStickerMessage(slug, reply))}
          onSendStarter={withReply((s: ConversationStarter, reply) => chat.sendStarterMessage(s, reply))}
          reply={
            replyTo
              ? {
                  author: replyTo.sender_id === me ? c.reply.replyingToYourself : c.reply.replyingTo(match.other.first_name),
                  snippet: snippetOf(replyTo),
                }
              : null
          }
          onCancelReply={() => setReplyTo(null)}
        />
        </>
        )}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-surface">
      <div className={cx("mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col")}>
        {header}
        {chat.status === "ready" && (
          <Link
            href="/chat-privacy"
            aria-label={`${c.privacy.note}. ${c.privacy.more}`}
            className="mx-4 flex min-h-11 items-center justify-center gap-1.5 text-xs text-muted"
          >
            <Lock aria-hidden className="size-3.5 shrink-0" />
            {c.privacy.note}
          </Link>
        )}
        {body}
      </div>
      {playing && match && !ended && (
        <PlaySheet
          matchId={matchId}
          name={match.other.first_name}
          openTypes={chat.games.filter(isOpen).map((g) => g.game_type) as GameType[]}
          onClose={() => setPlaying(false)}
          onInvited={chat.upsertGame}
        />
      )}
      {planning && !ended && (
        <PlanSheet matchId={matchId} onClose={() => setPlanning(false)} onSent={chat.refreshPlans} />
      )}
      {toast.region}
      {viewer.viewer}
      {safetyOpen && match && (
        <SafetySheet other={match.other} matchId={matchId} ended={ended} onClose={() => setSafetyOpen(false)} onLeave={leave} />
      )}
    </div>
  );
}
