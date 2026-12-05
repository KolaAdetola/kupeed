import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbSchema, organizationSchema } from "@/components/json-ld";
import { Markdown } from "@/components/markdown";
import { SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { loadLegalDocument } from "@/lib/legal";
import { buildMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "Terms of Service | Kupeed Campus Dating (18+)",
  description:
    "Read the Kupeed Terms of Service for verified 18+ Nigerian university students, covering campus eligibility, conduct, safety enforcement, and accounts.",
  path: "/terms",
});

export default async function TermsPage() {
  const doc = await loadLegalDocument("terms");
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "WebPage",
        name: doc.title,
        url: `${SITE_URL}/terms`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: doc.title, path: "/terms" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-5 py-12 sm:px-8 sm:py-16">
        <header className="flex flex-col gap-2 border-b border-line pb-6">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">Legal</p>
          <h1 className="font-display text-4xl leading-tight font-bold text-indigo">{doc.title}</h1>
          <p className="text-sm text-muted">
            Version {doc.version} · Last updated {doc.updated}
          </p>
        </header>
        <Markdown source={doc.source} />
        <nav aria-label="Related legal pages" className="mt-8 flex flex-wrap gap-6 border-t border-line pt-6 text-sm font-bold text-coral-text">
          <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Privacy Policy
          </Link>
          <Link href="/guidelines" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Community Guidelines
          </Link>
          <Link href="/contact" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Contact support
          </Link>
        </nav>
      </main>
      <SiteFooter />
    </>
  );
}
