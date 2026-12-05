export interface UniversityFaq {
  q: string;
  a: string;
}

export interface UniversityPage {
  /** URL slug under /universities/[slug], e.g. "nile-university". */
  slug: string;
  /** Official campus name. */
  name: string;
  /** Short display name. */
  shortName: string;
  city: string;
  state: string;
  /** Current launch stage for this school. */
  status: "live" | "waitlist";
  /** Honest summary of how students verify at this campus today. */
  verificationSummary: string;
  seo: {
    /** Under 60 characters. */
    title: string;
    /** Under 160 characters. */
    description: string;
  };
  hero: {
    badge: string;
    heading: string;
    intro: string;
  };
  highlights: { title: string; body: string }[];
  faq: UniversityFaq[];
}

/**
 * Central university registry. Adding a new campus here automatically creates
 * /universities/<slug>, its metadata, canonical URL, JSON-LD, and sitemap.xml entry.
 */
export const UNIVERSITIES: UniversityPage[] = [
  {
    slug: "nile-university",
    name: "Nile University of Nigeria",
    shortName: "Nile University",
    city: "Abuja",
    state: "FCT",
    status: "live",
    verificationSummary:
      "Pilot access at Nile University of Nigeria uses single-use invite codes issued by verified campus representatives.",
    seo: {
      title: "Kupeed at Nile University | Campus Dating (18+)",
      description:
        "Meet verified 18+ students at Nile University of Nigeria on Kupeed. Join with a campus rep invite code for paced matches, handles, and encrypted chats.",
    },
    hero: {
      badge: "Pilot live in Abuja · 18+ verified students",
      heading: "Kupeed at Nile University of Nigeria",
      intro:
        "Kupeed is live in pilot at Nile University of Nigeria. Connect with verified 18+ fellow students in Abuja through paced daily suggestions in your Today tab, shared-interest matching, and private user handles—with zero endless swiping.",
    },
    highlights: [
      {
        title: "Campus rep invite-code verification",
        body: "Every student at Nile University joins through a single-use invite code from a campus representative and confirms they are 18 or older before appearing in discovery.",
      },
      {
        title: "Paced Today tab batches",
        body: "Instead of infinite swiping, Kupeed surfaces a small batch of Nile University students matched by shared interests, relationship intent, course, and Vibe answers.",
      },
      {
        title: "Safe meetups on and around campus",
        body: "Browse curated campus date spots, play in-chat games to break the ice, and share a private check-in plan link with a trusted friend before meeting.",
      },
    ],
    faq: [
      {
        q: "How do Nile University students join Kupeed?",
        a: "Kupeed is currently in pilot at Nile University of Nigeria. Students aged 18+ can sign up on app.kupeed.com.ng using a single-use invite code from a Nile University campus representative, or join the waitlist on kupeed.com.ng.",
      },
      {
        q: "Can non-students or people outside Nile University see my profile?",
        a: "No. Discovery is isolated per campus, and every student must be verified and 18+ before they appear in anyone’s Today tab. Profiles are never exposed to search engines.",
      },
      {
        q: "Is Kupeed affiliated with Nile University of Nigeria?",
        a: "No. Kupeed is an independent app built for university students and is not operated, sponsored, or endorsed by Nile University of Nigeria.",
      },
      {
        q: "How are chats protected?",
        a: "Messages are encrypted at rest in our database and transmitted over HTTPS. Moderators cannot browse chats; only recent messages frozen into a user report can be reviewed by safety staff.",
      },
    ],
  },
];

export function getUniversity(slug: string): UniversityPage | undefined {
  return UNIVERSITIES.find((u) => u.slug === slug);
}
