import type { Metadata } from "next";
import {
  AmbassadorBand,
  Faq,
  FinalCta,
  Hero,
  HowItWorks,
  MoreThanMatches,
  Safety,
  SiteFooter,
  TrustStrip,
  WhatIsKupeed,
  WhyKupeed,
} from "@/components/sections";
import { SiteHeader } from "@/components/site-header";
import { Intro, IntroScript } from "@/components/intro";
import { JsonLd, faqPageSchema, organizationSchema, webApplicationSchema, websiteSchema } from "@/components/json-ld";
import { buildMetadata } from "@/lib/seo";
import { landing } from "@campus/shared/landing-copy";

export const metadata: Metadata = buildMetadata({
  title: landing.meta.title,
  description: landing.meta.description,
  path: "/",
  ogTitle: landing.meta.ogTitle,
});

// Everything on this page is rendered once at build time. The only JavaScript it ships is the waitlist form and motion.
export default function HomePage() {
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      organizationSchema(),
      websiteSchema(),
      webApplicationSchema(),
      faqPageSchema(landing.faq.items),
    ],
  };

  return (
    <>
      {/* The intro loader: the script decides (before any paint) whether this tab has seen it; the overlay is pure CSS. */}
      <IntroScript />
      <Intro />
      <JsonLd data={schema} />
      <SiteHeader />
      <main>
        <Hero />
        <TrustStrip />
        <WhatIsKupeed />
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
