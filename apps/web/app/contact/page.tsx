import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, breadcrumbSchema, organizationSchema } from "@/components/json-ld";
import { SiteFooter } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { buildMetadata } from "@/lib/seo";
import { SITE_URL, SOCIALS, SOCIAL_HANDLE, SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "Contact Kupeed | Support & Campus Ambassadors",
  description:
    "Reach Kupeed support at support@kupeed.com.ng, apply to bring Kupeed to your Nigerian university campus, or connect with @kupeedapp on social media.",
  path: "/contact",
});

export default function ContactPage() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      {
        "@type": "ContactPage",
        name: "Contact Kupeed",
        url: `${SITE_URL}/contact`,
        inLanguage: "en-NG",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "Contact", path: "/contact" },
      ]),
    ],
  };

  return (
    <>
      <JsonLd data={schema} />
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-5 py-12 sm:px-8 sm:py-16">
        <header className="flex flex-col gap-3">
          <p className="text-xs font-bold tracking-[0.14em] text-coral-ink uppercase">Contact</p>
          <h1 className="font-display text-4xl leading-tight font-bold text-indigo sm:text-5xl">
            Get in touch with the Kupeed team.
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-muted">
            Questions about account safety, NDPA privacy requests, moderation appeals, or bringing Kupeed to your
            university? Reach us directly below.
          </p>
        </header>

        <section className="grid gap-6 sm:grid-cols-2">
          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">Support &amp; safety email</h2>
            <p className="mt-2 leading-relaxed text-muted">
              For account help, safety concerns, gender-correction support, or NDPA data requests, email us at:
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-4 inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4"
            >
              {SUPPORT_EMAIL}
            </a>
          </article>

          <article className="rounded-3xl bg-card p-6 shadow-soft">
            <h2 className="font-display text-2xl font-bold text-indigo">Bring Kupeed to your campus</h2>
            <p className="mt-2 leading-relaxed text-muted">
              Want to help launch Kupeed at another Nigerian university? Apply to become a campus ambassador.
            </p>
            <Link
              href="/ambassadors"
              className="mt-4 inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4"
            >
              Apply as a campus ambassador
            </Link>
          </article>
        </section>

        <section className="rounded-3xl bg-card p-6 shadow-soft">
          <h2 className="font-display text-2xl font-bold text-indigo">Official social profiles ({SOCIAL_HANDLE})</h2>
          <p className="mt-2 text-muted">Follow Kupeed updates, campus announcements, and launch news:</p>
          <ul className="mt-4 flex flex-wrap gap-6 text-sm font-bold text-coral-text">
            <li>
              <a href={SOCIALS.instagram} rel="noopener noreferrer" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-4">
                Instagram ({SOCIAL_HANDLE})
              </a>
            </li>
            <li>
              <a href={SOCIALS.tiktok} rel="noopener noreferrer" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-4">
                TikTok ({SOCIAL_HANDLE})
              </a>
            </li>
            <li>
              <a href={SOCIALS.snapchat} rel="noopener noreferrer" target="_blank" className="inline-flex min-h-11 items-center underline underline-offset-4">
                Snapchat ({SOCIAL_HANDLE})
              </a>
            </li>
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
