/** The tabs that slide when you switch between them, in left-to-right order. Safety and the Campus sub-pages are deliberately not here. */
export const ANIMATED_TABS = ["/today", "/us", "/matches", "/campus", "/me"];

/**
 * Which way to slide when going from the current page to a tab, or nothing. A trip that starts or
 * ends outside these tabs (Safety, a chat, onboarding) returns undefined, so it doesn't animate.
 */
export function transitionTypesFor(from: string, to: string): string[] | undefined {
  const a = ANIMATED_TABS.findIndex((h) => from === h || from.startsWith(`${h}/`));
  const b = ANIMATED_TABS.indexOf(to);
  if (a < 0 || b < 0 || a === b) return undefined;
  return [b > a ? "tab-forward" : "tab-back"];
}
