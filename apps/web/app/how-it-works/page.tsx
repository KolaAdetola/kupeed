import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbSchema, organizationSchema } from "@/components/json-ld";
import { FinalCta, HowItWorks, MoreThanMatches, SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { buildMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "How Kupeed Works | Paced Matches & Handles (18+)",
  description:
    "See how Kupeed works for verified 18+ students: campus invite codes, paced Today tab batches, shared-interest matching, private @handles, and encrypted chats.",
  path: "/how-it-works",
});

export default function HowItWorksPage() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "WebPage",
        name: "How Kupeed Works",
        url: `${SITE_URL}/how-it-works`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "How it works", path: "/how-it-works" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main>
        <section className="mx-auto w-full max-w-6xl px-5 pt-12 sm:px-8 sm:pt-16">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">How Kupeed works</p>
          <h1 className="font-display mt-3 max-w-3xl text-4xl leading-tight font-bold text-indigo sm:text-5xl">
            How Kupeed helps verified students meet without endless swiping.
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
            Every feature on Kupeed is designed for verified 18+ university students who want real conversations, clear
            intent, and campus-first trust.
          </p>
        </section>

        <HowItWorks />

        <section className="mx-auto grid w-full max-w-6xl gap-6 px-5 pb-12 sm:grid-cols-2 sm:px-8 lg:grid-cols-3">
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-xl font-bold text-indigo">Today tab &amp; shared interests</h2>
            <p className="mt-2 leading-relaxed text-muted">
              Your Today tab delivers paced batches of students on your campus rather than an endless stack. Suggestions
              consider shared interests, relationship intent, course, and Vibe questionnaire answers—with zero public
              like counts or rejection teasers.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-xl font-bold text-indigo">Private user @handles</h2>
            <p className="mt-2 leading-relaxed text-muted">
              Pick a unique @handle to share with someone you met at a lecture or event. Signed-in verified students on
              the same campus can look up an exact handle and send a connection request—without any public directory.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-xl font-bold text-indigo">Encrypted-at-rest chats</h2>
            <p className="mt-2 leading-relaxed text-muted">
              Once you match, message with conversation starters, replies, stickers, and in-chat games like This or That.
              Messages are encrypted at rest in our database and over HTTPS in transit.
            </p>
          </article>
        </section>

        <MoreThanMatches />

        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-6 px-5 pb-6 text-sm font-bold text-coral-text sm:px-8">
          <Link href="/safety" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Read about Kupeed safety &amp; verification
          </Link>
          <Link href="/faq" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Frequently asked questions
          </Link>
        </div>
      </main>
      <FinalCta />
      <SiteFooter />
    </>
  );
}
