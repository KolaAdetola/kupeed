import { AmbassadorBand, Faq, FinalCta, Hero, HowItWorks, MoreThanMatches, Safety, SiteFooter, TrustStrip, WhyKupeed } from "@/components/sections";
import { SiteHeader } from "@/components/site-header";

// Everything on this page is rendered once at build time. The only JavaScript it ships is the waitlist form.
export default function HomePage() {
  return (
    <>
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
