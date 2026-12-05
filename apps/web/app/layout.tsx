import type { Metadata, Viewport } from "next";
import { Fredoka, Plus_Jakarta_Sans } from "next/font/google";
import { APP_NAME } from "@campus/shared/brand";
import { landing } from "@campus/shared/landing-copy";
import { CopyJson } from "@/components/waitlist-form";
import { GOOGLE_SITE_VERIFICATION, SITE_URL } from "@/lib/site";
import "./globals.css";

const fredoka = Fredoka({ variable: "--font-fredoka", subsets: ["latin"], weight: ["500", "600", "700"], display: "swap" });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: landing.meta.title,
  description: landing.meta.description,
  applicationName: APP_NAME,
  verification: {
    // Fallback HTML verification tag for Google Search Console (prefer DNS TXT on kupeed.com.ng)
    google: GOOGLE_SITE_VERIFICATION,
  },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: landing.meta.ogTitle,
    description: landing.meta.description,
    url: "/",
    locale: "en_NG",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Kupeed — Campus dating for verified university students in Nigeria (18+)",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: landing.meta.ogTitle,
    description: landing.meta.description,
    images: ["/twitter-image.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#FFF8F0",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-theme="light" keeps the colour tokens in their light values, whatever the visitor's device prefers.
    <html lang="en-NG" data-theme="light" className={`${fredoka.variable} ${jakarta.variable} antialiased`}>
      <body className="bg-surface text-ink">
        {children}
        {/* The wording for the script below, then the script: the only JavaScript on the page (a few KB, no framework). */}
        <CopyJson />
        <script src="/waitlist.js" defer />
        {/* Motion and small behaviours. It loads GSAP lazily, after the page has painted, and not at all with reduced motion. */}
        <script src="/motion.js" defer />
        {/* Vercel Web Analytics: cookieless page views. Only on Vercel (the file doesn't exist anywhere else), and no framework code. */}
        {process.env.VERCEL === "1" && <script src="/_vercel/insights/script.js" defer />}
      </body>
    </html>
  );
}
