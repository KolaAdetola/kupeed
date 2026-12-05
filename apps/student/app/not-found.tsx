import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 py-10">
      <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">We couldn&rsquo;t find that page</h1>
      <p className="text-muted">It may have moved or the link may be out of date.</p>
      <Link href="/" className="inline-flex min-h-11 items-center self-start font-bold text-coral-text underline underline-offset-4">
        Back to Kupeed
      </Link>
    </main>
  );
}
