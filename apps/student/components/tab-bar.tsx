"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Heart, Home, MessageCircle, User } from "lucide-react";
import { transitionTypesFor } from "@/lib/tab-transitions";
import { cx } from "@/components/ui";
import { useCouple } from "@/components/couples/couple-provider";
import { TEAM_CHAT_READ_EVENT, copy, getMyPhotoGate, getTeamChatSummary } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";

const TABS = [
  { href: "/today", label: "Today", icon: Home },
  { href: "/matches", label: "Matches", icon: MessageCircle },
  { href: "/campus", label: "Campus", icon: CalendarDays },
  { href: "/me", label: "Me", icon: User },
];

/** Highlights the current tab. Wrap in <Suspense> (see TabBarFallback). */
export function TabBar() {
  const path = usePathname();
  return <TabNav path={path} />;
}

/** Same bar without a highlighted tab, shown while the route streams in. */
export function TabBarFallback() {
  return <TabNav path="" />;
}

/** Students in an active couple get Us and Chat instead of Today and Matches; Chat opens their conversation. */
function TabNav({ path }: { path: string }) {
  const { status } = useCouple();
  const teamUnread = useTeamUnread(path);
  const photoLocked = usePhotoLocked(path);
  const tabs =
    status?.status === "active"
      ? [
          { href: "/us", label: copy.couples.tabs.us, icon: Heart },
          { href: `/matches/${status.match_id}`, label: copy.couples.tabs.chat, icon: MessageCircle },
          { href: "/campus", label: copy.couples.tabs.campus, icon: CalendarDays },
          { href: "/me", label: copy.couples.tabs.me, icon: User },
        ]
      : TABS;
  return (
    <nav
      aria-label="Main"
      // Named, so the bar holds still while the page behind it slides (see globals.css).
      style={{ viewTransitionName: "tab-bar" }}
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mx-auto grid max-w-md grid-cols-4 rounded-[28px] bg-card p-2 shadow-lifted"
    >
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = path === href || path.startsWith(`${href}/`);
        // Unread Kupeed Team messages: a dot on Matches. A dot, not a number, and never for anything about other people.
        const dot = (href === "/matches" && teamUnread) || (href === "/me" && photoLocked);
        const dotText = href === "/me" ? copy.photoGate.meDot : copy.announcements.tabDot;
        return (
          <Link
            key={href}
            href={href}
            transitionTypes={transitionTypesFor(path, href)}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[20px] text-xs",
              active ? "bg-coral-tint font-bold text-ink-fixed" : "font-semibold text-muted",
            )}
          >
            <span className="relative">
              <Icon aria-hidden className="size-6" />
              {dot && <span aria-hidden className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-coral ring-2 ring-card" />}
            </span>
            {label}
            {dot && <span className="sr-only">, {dotText}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** True when the Kupeed Team chat has something unread. Checked on each navigation, and cleared as soon as the chat is read. */
function useTeamUnread(path: string): boolean {
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    getTeamChatSummary(getSupabase()).then(
      (s) => alive && setUnread(s.unread > 0),
      () => {}, // no dot if it can't load
    );
    const cleared = () => setUnread(false);
    window.addEventListener(TEAM_CHAT_READ_EVENT, cleared);
    return () => {
      alive = false;
      window.removeEventListener(TEAM_CHAT_READ_EVENT, cleared);
    };
  }, [path]);
  return unread;
}

/** True while the student has no photo (no picks, not shown): a red dot on Me until they add one. */
function usePhotoLocked(path: string): boolean {
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    getMyPhotoGate(getSupabase()).then(
      (g) => alive && setLocked(g.locked),
      () => {}, // no dot if it can't load (or the migration isn't in yet)
    );
    return () => {
      alive = false;
    };
  }, [path]);
  return locked;
}
