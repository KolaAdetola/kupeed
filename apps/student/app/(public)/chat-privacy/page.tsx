import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { LEGAL_PATHS, copy } from "@campus/shared";

export const metadata = { title: "Your chats are private" };

const c = copy.chatPrivacy;

/** What "encrypted and private" means for a chat. Public like the legal pages, so the chat can link to it. */
export default function Page() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-6 pt-8 pb-12">
      <Link
        href="/"
        aria-label={c.back}
        className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      <header className="flex flex-col gap-3">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-mint text-ink-fixed">
          <Lock aria-hidden className="size-6" />
        </span>
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{c.title}</h1>
        <p className="leading-relaxed">{c.promise}</p>
      </header>
      <section className="flex flex-col gap-1.5">
        <h2 className="font-display text-xl font-bold text-indigo dark:text-ink">{c.how.title}</h2>
        <p className="leading-relaxed text-muted">{c.how.body}</p>
      </section>
      <section className="flex flex-col gap-1.5">
        <h2 className="font-display text-xl font-bold text-indigo dark:text-ink">{c.report.title}</h2>
        <p className="leading-relaxed text-muted">{c.report.body}</p>
      </section>
      <Link
        href={LEGAL_PATHS.privacy}
        className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4"
      >
        {c.more}
      </Link>
    </main>
  );
}
