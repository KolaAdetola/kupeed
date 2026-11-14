import { AmbassadorBand, Faq, FinalCta, Hero, HowItWorks, MoreThanMatches, Safety, SiteFooter, TrustStrip, WhyKupeed } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { Intro, IntroScript } from "@/components/intro";
import { landing } from "@campus/shared/landing-copy";
import { SITE_URL, SOCIALS } from "@/lib/site";

/** Structured data for search engines: who we are, and the FAQ as questions and answers (the same words as the page). */
function JsonLd() {
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "Kupeed",
        url: SITE_URL,
        logo: `${SITE_URL}/icon.svg`,
        ...(SOCIALS.instagram || SOCIALS.tiktok ? { sameAs: [SOCIALS.instagram, SOCIALS.tiktok].filter(Boolean) } : {}),
      },
      {
        "@type": "FAQPage",
        mainEntity: landing.faq.items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
      },
    ],
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

// Everything on this page is rendered once at build time. The only JavaScript it ships is the waitlist form.
export default function HomePage() {
  return (
    <>
      {/* The intro loader: the script decides (before any paint) whether this tab has seen it; the overlay is pure CSS. */}
      <IntroScript />
      <Intro />
      <JsonLd />
      <SiteHeader />
      <main>
        <Hero />
        <TrustStrip />
        <HowItWorks />
        <WhyKupeed />
        <Safety />
        <MoreThanMatches />
        <Faq />
        <FinalCta />
        <AmbassadorBand />
      </main>
      <SiteFooter />
    </>
  );
}
