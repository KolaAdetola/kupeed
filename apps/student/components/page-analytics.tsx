"use client";

import { Analytics } from "@vercel/analytics/next";
import { scrubAnalyticsUrl } from "@campus/shared";

/**
 * Vercel Web Analytics: cookieless page views, counted by screen. Ids, tokens and query strings never leave the browser
 * (a match, a game, a shared plan link, a reset link), and a page whose address can't be cleaned is not counted at all.
 */
export function PageAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        const url = scrubAnalyticsUrl(event.url);
        return url ? { ...event, url } : null;
      }}
    />
  );
}
