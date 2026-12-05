import type { Metadata } from "next";
import { APP_NAME } from "@campus/shared/brand";

interface SeoInput {
  /** Page title (keep under 60 characters). */
  title: string;
  /** Meta description (keep under 160 characters). */
  description: string;
  /** Canonical path on kupeed.com.ng, e.g. "/about" or "/universities/nile-university". */
  path: string;
  /** Optional Open Graph / Twitter title override. */
  ogTitle?: string;
  /** Set true on utility pages like /confirm and /unsubscribe. */
  noindex?: boolean;
}

const OG_IMAGE = {
  url: "/opengraph-image.png",
  width: 1200,
  height: 630,
  alt: "Kupeed — Campus dating for verified university students in Nigeria (18+)",
} as const;

/** Builds consistent Next.js Metadata (title, description, canonical, Open Graph, Twitter, and robots). */
export function buildMetadata({ title, description, path, ogTitle, noindex = false }: SeoInput): Metadata {
  const socialTitle = ogTitle ?? title;
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: noindex
      ? { index: false, follow: false }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        },
    openGraph: {
      type: "website",
      siteName: APP_NAME,
      title: socialTitle,
      description,
      url: path,
      locale: "en_NG",
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: ["/twitter-image.png"],
    },
  };
}
