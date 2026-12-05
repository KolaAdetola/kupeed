import { APP_NAME } from "@campus/shared/brand";
import { APP_URL, SITE_URL, SOCIALS, SUPPORT_EMAIL } from "@/lib/site";

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

export function organizationSchema() {
  return {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: APP_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
    email: `mailto:${SUPPORT_EMAIL}`,
    sameAs: [SOCIALS.instagram, SOCIALS.tiktok, SOCIALS.snapchat].filter(Boolean),
  };
}

export function websiteSchema() {
  return {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: APP_NAME,
    url: SITE_URL,
    inLanguage: "en-NG",
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
}

export function webApplicationSchema() {
  return {
    "@type": "WebApplication",
    "@id": `${SITE_URL}/#webapp`,
    name: APP_NAME,
    url: APP_URL,
    applicationCategory: "SocialNetworkingApplication",
    operatingSystem: "Web, iOS, Android",
    browserRequirements: "Requires JavaScript and a modern mobile or desktop browser",
    inLanguage: "en-NG",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "NGN",
    },
    audience: {
      "@type": "PeopleAudience",
      requiredMinAge: 18,
      audienceType: "Verified university students in Nigeria aged 18 and above",
    },
    provider: { "@id": `${SITE_URL}/#organization` },
  };
}

export function faqPageSchema(items: readonly { q: string; a: string }[]) {
  return {
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${SITE_URL}${item.path === "/" ? "" : item.path}`,
    })),
  };
}
