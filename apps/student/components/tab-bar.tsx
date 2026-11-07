"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Heart, Home, MessageCircle, User } from "lucide-react";
import { transitionTypesFor } from "@/lib/tab-transitions";
import { cx } from "@/components/ui";
import { useCouple } from "@/components/couples/couple-provider";
import { copy } from "@campus/shared";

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
            <Icon aria-hidden className="size-6" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
