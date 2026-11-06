import { ViewTransition, type ReactNode } from "react";

/**
 * Wraps the content of a tab page (Today, Matches, Me) so it slides a little in the direction of
 * travel when you switch tabs. It goes in each page, not the layout: a layout never unmounts,
 * so it would never play.
 *
 * Only navigations that carry one of these transition types animate (the tab bar adds them).
 * Everything else, notably any trip to or from Safety, has no type and falls through to "none".
 * That is how the safety screens stay still. See globals.css for the animations themselves.
 */
const byType = { "tab-forward": "tab-forward", "tab-back": "tab-back", default: "none" } as const;

export function TabTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={byType} exit={byType} default="none">
      {children}
    </ViewTransition>
  );
}
