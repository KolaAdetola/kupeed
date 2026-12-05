import type { Metadata } from "next";
import Link from "next/link";
import { landing } from "@campus/shared/landing-copy";
import { JsonLd, breadcrumbSchema, faqPageSchema, organizationSchema } from "@/components/json-ld";
import { Faq, FinalCta, SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { buildMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "Kupeed FAQ | Verification, Safety & Schools (18+)",
  description:
    "Answers about Kupeed for 18+ Nigerian university students: campus verification, Nile University pilot access, free membership, chat encryption, and safety.",
  path: "/faq",
});

export default function FaqPage() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "WebPage",
        name: "Kupeed FAQ",
        url: `${SITE_URL}/faq`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      faqPageSchema(landing.faq.items),
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "FAQ", path: "/faq" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main>
        <section className="mx-auto w-full max-w-4xl px-5 pt-12 pb-6 sm:px-8 sm:pt-16">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">Frequently asked questions</p>
          <h1 className="font-display mt-3 text-4xl leading-tight font-bold text-indigo sm:text-5xl">
            Everything you need to know about Kupeed.
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-muted">
            Straight answers on who can join (18+ verified university students), how Nile University pilot verification
            works, privacy, chat encryption, and safety.
          </p>
        </section>

        <Faq />

        <div className="mx-auto flex w-full max-w-4xl flex-wrap gap-6 px-5 pt-8 text-sm font-bold text-coral-text sm:px-8">
          <Link href="/universities/nile-university" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Nile University guide
          </Link>
          <Link href="/safety" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Safety &amp; verification
          </Link>
          <Link href="/contact" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Still have a question? Contact us
          </Link>
        </div>
      </main>
      <FinalCta />
      <SiteFooter />
    </>
  );
}
