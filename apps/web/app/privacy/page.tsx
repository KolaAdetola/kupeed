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
  title: "Privacy Policy | Kupeed (18+ Verified Students)",
  description:
    "Read the Kupeed Privacy Policy under Nigeria NDPA 2023: what data we collect for verified 18+ students, how chats are encrypted, and your rights.",
  path: "/privacy",
});

export default async function PrivacyPage() {
  const doc = await loadLegalDocument("privacy");
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "WebPage",
        name: doc.title,
        url: `${SITE_URL}/privacy`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: doc.title, path: "/privacy" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-5 py-12 sm:px-8 sm:py-16">
        <header className="flex flex-col gap-2 border-b border-line pb-6">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">Legal · NDPA 2023</p>
          <h1 className="font-display text-4xl leading-tight font-bold text-indigo">{doc.title}</h1>
          <p className="text-sm text-muted">
            Version {doc.version} · Last updated {doc.updated}
          </p>
        </header>
        <Markdown source={doc.source} />
        <nav aria-label="Related legal pages" className="mt-8 flex flex-wrap gap-6 border-t border-line pt-6 text-sm font-bold text-coral-text">
          <Link href="/terms" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Terms of Service
          </Link>
          <Link href="/guidelines" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Community Guidelines
          </Link>
          <Link href="/safety" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Safety &amp; verification
          </Link>
        </nav>
      </main>
      <SiteFooter />
    </>
  );
}
