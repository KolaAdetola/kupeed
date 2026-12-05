import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbSchema, organizationSchema } from "@/components/json-ld";
import { FinalCta, Safety, SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { buildMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "Kupeed Safety & Verification | 18+ Verified Students",
  description:
    "How Kupeed protects 18+ university students: campus verification, human-reviewed reports, block & hide controls, encrypted-at-rest chats, and safe meetups.",
  path: "/safety",
});

export default function SafetyPage() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "WebPage",
        name: "Kupeed Safety and Verification",
        url: `${SITE_URL}/safety`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "Safety & Verification", path: "/safety" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main>
        <section className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">Safety &amp; verification</p>
          <h1 className="font-display mt-3 max-w-3xl text-4xl leading-tight font-bold text-indigo sm:text-5xl">
            Safety and 18+ student verification built into Kupeed.
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
            Every account on Kupeed is gated by age (18+ strictly enforced) and campus verification before anyone can
            appear in discovery or view profiles.
          </p>
        </section>

        <Safety />

        <section id="chat-privacy" className="mx-auto grid w-full max-w-6xl gap-6 px-5 py-16 sm:grid-cols-2 sm:px-8">
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">How verification works today</h2>
            <p className="mt-3 leading-relaxed text-muted">
              During our pilot at Nile University of Nigeria, verified campus representatives issue single-use invite
              codes to confirmed students aged 18 and above. You cannot enter your campus feed without redeeming a valid
              code and finishing your profile with real photos.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">How chat encryption works</h2>
            <p className="mt-3 leading-relaxed text-muted">
              Chat messages are encrypted at rest in our database and protected over HTTPS in transit. They are not
              end-to-end encrypted, because our servers decrypt messages to deliver them to you and your match.
              Moderators cannot browse chats—only the recent messages frozen into a report you submit can be reviewed.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">Zero public profile exposure</h2>
            <p className="mt-3 leading-relaxed text-muted">
              All student screens live on app.kupeed.com.ng behind authentication and are blocked from search engines via
              noindex headers and robots.txt. Even shared @handle links reveal zero personal details to signed-out
              visitors.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">Safe campus meetups</h2>
            <p className="mt-3 leading-relaxed text-muted">
              Inside a match chat, you can propose meeting at curated campus spots and generate a temporary private
              check-in link for a trusted friend that shows only first names, spot, time, and check-in status—and expires
              automatically after the meetup.
            </p>
          </article>
        </section>

        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-6 px-5 pb-4 text-sm font-bold text-coral-text sm:px-8">
          <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Privacy Policy
          </Link>
          <Link href="/guidelines" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Community Guidelines
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Terms of Service
          </Link>
        </div>
      </main>
      <FinalCta />
      <SiteFooter />
    </>
  );
}
