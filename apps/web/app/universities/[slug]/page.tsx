import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd, breadcrumbSchema, faqPageSchema, organizationSchema } from "@/components/json-ld";
import { FinalCta, SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { buildMetadata } from "@/lib/seo";
import { APP_URL, SITE_URL } from "@/lib/site";
import { UNIVERSITIES, getUniversity } from "@/lib/universities";

export const dynamicParams = false;

export function generateStaticParams() {
  return UNIVERSITIES.map((u) => ({ slug: u.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const uni = getUniversity(slug);
  if (!uni) return {};
  return buildMetadata({
    title: uni.seo.title,
    description: uni.seo.description,
    path: `/universities/${uni.slug}`,
  });
}

export default async function UniversityDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const uni = getUniversity(slug);
  if (!uni) notFound();

  const pagePath = `/universities/${uni.slug}`;
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "WebPage",
        name: uni.hero.heading,
        description: uni.seo.description,
        url: `${SITE_URL}${pagePath}`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      faqPageSchema(uni.faq),
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "Universities", path: "/universities" },
        { name: uni.shortName, path: pagePath },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-5 py-12 sm:px-8 sm:py-16">
        <header className="flex flex-col gap-4">
          <span className="inline-flex w-fit rounded-full bg-mint-tint px-3.5 py-1.5 text-xs font-bold text-ink-fixed">
            {uni.hero.badge}
          </span>
          <h1 className="font-display text-4xl leading-tight font-bold text-indigo sm:text-5xl">
            {uni.hero.heading}
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-muted">{uni.hero.intro}</p>
          <div className="flex flex-wrap gap-4 pt-2">
            <a
              href={APP_URL}
              className="font-display inline-flex min-h-12 items-center rounded-[20px] bg-coral px-6 text-base font-semibold text-ink-fixed shadow-chunky-coral transition-transform active:translate-y-1"
            >
              Open Kupeed app (invite code)
            </a>
            <Link
              href="/#waitlist"
              className="inline-flex min-h-12 items-center rounded-[20px] bg-card px-6 text-base font-bold text-indigo shadow-soft"
            >
              Join waitlist
            </Link>
          </div>
        </header>

        <section className="grid gap-6 md:grid-cols-3">
          {uni.highlights.map((h) => (
            <article key={h.title} className="rounded-3xl bg-card p-6 shadow-soft">
              <h2 className="font-display text-xl font-bold text-indigo">{h.title}</h2>
              <p className="mt-2 leading-relaxed text-muted">{h.body}</p>
            </article>
          ))}
        </section>

        <section className="rounded-3xl bg-sand p-6 sm:p-8">
          <h2 className="font-display text-2xl font-bold text-indigo">{uni.shortName} FAQ</h2>
          <div className="mt-6 flex flex-col gap-3">
            {uni.faq.map((item) => (
              <details key={item.q} className="rounded-2xl bg-card shadow-soft">
                <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3 font-bold text-indigo">
                  {item.q}
                </summary>
                <p className="px-5 pb-5 text-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap gap-6 text-sm font-bold text-coral-text">
          <Link href="/universities" className="inline-flex min-h-11 items-center underline underline-offset-4">
            All universities
          </Link>
          <Link href="/safety" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Safety &amp; verification
          </Link>
          <Link href="/ambassadors" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Apply as a campus ambassador
          </Link>
        </div>
      </main>
      <FinalCta />
      <SiteFooter />
    </>
  );
}
