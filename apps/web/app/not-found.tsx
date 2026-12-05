import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Page not found · Kupeed",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-5 py-10">
      <Logo />
      <h1 className="font-display text-3xl font-bold text-indigo">We couldn’t find that page</h1>
      <p className="text-muted">It may have moved or the address may be mistyped. Head back to Kupeed’s home page to explore or join the waitlist.</p>
      <Link href="/" className="inline-flex min-h-11 items-center self-start font-bold text-coral-text underline underline-offset-4">
        Back to the home page
      </Link>
    </main>
  );
}
