import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbSchema, organizationSchema } from "@/components/json-ld";
import { FinalCta, SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { buildMetadata } from "@/lib/seo";
import { APP_URL, SITE_URL } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "About Kupeed | Verified Campus Dating in Nigeria",
  description:
    "Learn about Kupeed, the Nigerian campus dating app for verified 18+ university students. Launching at Nile University for real campus connections.",
  path: "/about",
});

export default function AboutPage() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "AboutPage",
        name: "About Kupeed",
        url: `${SITE_URL}/about`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "About", path: "/about" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-12 px-5 py-12 sm:px-8 sm:py-16">
        <header className="flex flex-col gap-4">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">About Kupeed</p>
          <h1 className="font-display text-4xl leading-tight font-bold text-indigo sm:text-5xl">
            Built for trust inside the campus community.
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-muted">
            Kupeed is a campus dating and connection app for verified university students in Nigeria aged 18 and above.
            We launched our pilot at Nile University of Nigeria in Abuja so students can build real relationships without
            endless swiping or unverified strangers.
          </p>
        </header>

        <section className="grid gap-6 sm:grid-cols-2">
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">Why we built Kupeed</h2>
            <p className="mt-3 leading-relaxed text-muted">
              Most dating apps mix entire cities together, reward endless swiping, and treat safety as an afterthought.
              Kupeed keeps discovery within your own verified university campus and focuses on quality over volume.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">Verified 18+ students only</h2>
            <p className="mt-3 leading-relaxed text-muted">
              Everyone on Kupeed must be at least 18 years old and verified before they appear in anyone&apos;s feed. At
              Nile University, campus representatives issue single-use invite codes to confirmed students.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">Privacy by design</h2>
            <p className="mt-3 leading-relaxed text-muted">
              Student profiles, photos, and handles are never listed in public directories or indexed by search engines.
              Your birth date and email stay private, and chat messages are encrypted at rest in our database.
            </p>
          </article>
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">School by school rollout</h2>
            <p className="mt-3 leading-relaxed text-muted">
              Rather than opening everywhere at once, Kupeed launches campus by campus with local student ambassadors.
              Students at other Nigerian universities can join the waitlist or apply to launch Kupeed at their school.
            </p>
          </article>
        </section>

        <section className="flex flex-wrap gap-4 rounded-3xl bg-coral-tint p-6 sm:p-8">
          <div className="flex flex-1 flex-col gap-2">
            <h2 className="font-display text-2xl font-bold text-indigo">Explore more</h2>
            <p className="text-ink-fixed/80">
              See how Kupeed works day to day, inspect our safety tools, or check Nile University pilot details.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm font-bold">
            <Link href="/how-it-works" className="inline-flex min-h-11 items-center text-coral-ink underline underline-offset-4">
              How it works
            </Link>
            <Link href="/safety" className="inline-flex min-h-11 items-center text-coral-ink underline underline-offset-4">
              Safety &amp; verification
            </Link>
            <Link href="/universities/nile-university" className="inline-flex min-h-11 items-center text-coral-ink underline underline-offset-4">
              Nile University
            </Link>
            <a href={APP_URL} className="inline-flex min-h-11 items-center text-indigo underline underline-offset-4">
              Open student app
            </a>
          </div>
        </section>
      </main>
      <FinalCta />
      <SiteFooter />
    </>
  );
}
