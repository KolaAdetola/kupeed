import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbSchema, organizationSchema } from "@/components/json-ld";
import { FinalCta, SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { buildMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";
import { UNIVERSITIES } from "@/lib/universities";

export const metadata: Metadata = buildMetadata({
  title: "Supported Universities | Kupeed Nigeria (18+)",
  description:
    "Explore Nigerian universities on Kupeed. Currently live in pilot at Nile University of Nigeria for 18+ verified students, with waitlist open for new campuses.",
  path: "/universities",
});

export default function UniversitiesPage() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "CollectionPage",
        name: "Universities on Kupeed",
        url: `${SITE_URL}/universities`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "Universities", path: "/universities" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-12 sm:px-8 sm:py-16">
        <header className="flex flex-col gap-3">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">Campuses</p>
          <h1 className="font-display text-4xl leading-tight font-bold text-indigo sm:text-5xl">
            Universities on Kupeed
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-muted">
            Kupeed opens school by school so every campus community stays verified, 18+, and trusted. We are launching
            first at Nile University of Nigeria, with more Nigerian campuses joining via waitlist and campus
            ambassadors.
          </p>
        </header>

        <section className="grid gap-6 md:grid-cols-2">
          {UNIVERSITIES.map((u) => (
            <article key={u.slug} className="flex flex-col justify-between gap-4 rounded-3xl bg-card p-6 shadow-soft">
              <div className="flex flex-col gap-2">
                <span className="inline-flex w-fit rounded-full bg-mint-tint px-3 py-1 text-xs font-bold text-ink-fixed">
                  {u.status === "live" ? "Pilot live" : "Opening soon"} · {u.city}
                </span>
                <h2 className="font-display text-2xl font-bold text-indigo">{u.name}</h2>
                <p className="leading-relaxed text-muted">{u.verificationSummary}</p>
              </div>
              <Link
                href={`/universities/${u.slug}`}
                className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4"
              >
                Explore Kupeed at {u.shortName}
              </Link>
            </article>
          ))}

          <article className="flex flex-col justify-between gap-4 rounded-3xl bg-coral-tint p-6">
            <div className="flex flex-col gap-2">
              <span className="inline-flex w-fit rounded-full bg-card px-3 py-1 text-xs font-bold text-indigo">
                Expanding across Nigeria
              </span>
              <h2 className="font-display text-2xl font-bold text-indigo">Don&apos;t see your university yet?</h2>
              <p className="leading-relaxed text-ink-fixed/80">
                Join the waitlist with your school name, or apply to become a campus ambassador and help launch Kupeed at
                your university.
              </p>
            </div>
            <div className="flex flex-wrap gap-5 text-sm font-bold">
              <Link href="/#waitlist" className="inline-flex min-h-11 items-center text-coral-ink underline underline-offset-4">
                Join the waitlist
              </Link>
              <Link href="/ambassadors" className="inline-flex min-h-11 items-center text-indigo underline underline-offset-4">
                Become an ambassador
              </Link>
            </div>
          </article>
        </section>
      </main>
      <FinalCta />
      <SiteFooter />
    </>
  );
}
