import Link from "next/link";
import { landing } from "@campus/shared/landing-copy";
import { waitlistEndpoint } from "@campus/shared/waitlist";
import { SUPABASE_URL } from "@/lib/site";

/**
 * The page behind the link in a waitlist email, as plain HTML. public/waitlist.js reads the token from the address and
 * asks the waitlist function to confirm (or unsubscribe), then fills in the answer. Doing it in the browser means an
 * email program that only previews the link doesn't confirm or unsubscribe anyone.
 */
export function TokenAction({ action }: { action: "confirm" | "unsubscribe" }) {
  const c = landing[action];
  return (
    <div
      data-token-action={action}
      data-endpoint={SUPABASE_URL ? waitlistEndpoint(SUPABASE_URL) : ""}
      role="status"
      aria-live="polite"
      className="flex flex-col gap-3 rounded-3xl bg-card p-6 shadow-lifted"
    >
      <h1 data-title className="font-display text-3xl leading-tight font-bold text-indigo">
        {c.title}
      </h1>
      <p data-body hidden className="text-muted" />
      <Link data-home hidden href="/" className="mt-2 inline-flex min-h-11 items-center self-start font-bold text-coral-text underline underline-offset-4">
        {c.home}
      </Link>
      <noscript>
        <p className="text-sm text-muted">Please turn on JavaScript to finish this.</p>
      </noscript>
    </div>
  );
}
