import { APP_NAME } from './brand';

/**
 * Everything the landing page says. It lives in its own file (not in copy.ts) so the page and its waitlist form only
 * download their own words, not the student app's.
 */
export const landing = {
  meta: {
    title: `${APP_NAME}: campus dating for verified students`,
    description:
      'Kupeed is a dating app for real students. A few thoughtful people a day, conversations that go somewhere, and safety built in from the start. Join the waitlist.',
    ogTitle: 'No more awkward cafeteria stares.',
  },
  nav: {
    logoLabel: `${APP_NAME} home`,
    links: [
      { href: '#how-it-works', label: 'How it works' },
      { href: '#why', label: 'Why Kupeed' },
      { href: '#safety', label: 'Safety' },
      { href: '#faq', label: 'FAQ' },
    ],
    cta: 'Join the waitlist',
    ariaLabel: 'Main',
  },
  hero: {
    pill: 'For verified Nile students, 18+',
    title: 'No more awkward cafeteria stares.',
    body: `${APP_NAME} is a dating app for real students. A few thoughtful people a day, conversations that go somewhere, and safety built in from the start.`,
    mock: {
      count: '3 new people to meet today',
      verified: 'Verified student',
      name: 'Zainab, 21',
      detail: 'Software Eng · 400L',
      chips: ['Afrobeats', 'Late-night coding'],
      pass: 'Pass',
      like: 'Interested',
      aria: `A preview of a ${APP_NAME} profile card. The person shown is an illustration.`,
    },
  },
  form: {
    email: 'Email',
    emailPlaceholder: 'you@email.com',
    year: 'Year',
    yearPlaceholder: 'Choose your level',
    consent: `I'm 18 or older, and I'm happy for ${APP_NAME} to email me when it opens.`,
    privacy: 'Privacy Policy',
    submit: 'Save my spot',
    submitting: 'Saving…',
    note: 'One email when we launch. No spam, ever. Unsubscribe anytime.',
    success: "You're on the list! Check your inbox to confirm.",
    successHint: "Can't find it? Look in spam or promotions.",
    errors: {
      invalid_email: "That doesn't look like an email address.",
      invalid_year: 'Choose your level.',
      not_18: `${APP_NAME} is for people aged 18 and over.`,
      rate_limited: 'Too many tries. Please wait a little and try again.',
      bot_check: "We couldn't check that you're a person. Please try again.",
      unavailable: 'Something went wrong on our side. Please try again in a moment.',
      network: 'Check your connection and try again.',
    },
  },
  trust: ['Verified students only', 'A few people a day, not endless swiping', 'Every report reviewed by a real person'],
  how: {
    eyebrow: 'How it works',
    title: 'Three steps from “who’s that?” to “hey”.',
    steps: [
      {
        title: 'Verify you’re a student',
        body: 'Sign in with your school email, or upload your student ID. A real person checks it, and your ID is deleted after review.',
      },
      {
        title: 'Meet a few people each morning',
        body: 'Every day Kupeed picks a handful of students who share your interests and want the same thing you do.',
      },
      {
        title: 'Match, then say hi',
        body: 'It’s a match only when you both say yes. Campus conversation starters and games make the first message easy.',
      },
    ],
  },
  why: {
    eyebrow: 'Why Kupeed',
    title: 'Built for trust, not endless swiping.',
    paragraphs: [
      'Campus is where so many real relationships start, but most dating apps weren’t built for it. They’re crowded with strangers, designed to keep you swiping, and quiet about safety.',
      'Kupeed exists to change that. Everyone is a verified student from your own campus. You see a few people a day, chosen with care, so every profile gets real attention. And safety isn’t a setting. It’s the foundation.',
    ],
    columns: { others: 'Most dating apps', us: 'Kupeed' },
    rows: [
      { others: 'Anyone can sign up', us: 'Verified students, 18+' },
      { others: 'Endless swiping', us: 'A few curated people a day' },
      { others: 'Like counts and “someone likes you” teasers', us: 'No rejection signals, ever' },
      { others: 'Safety buried in settings', us: 'Real people review every report' },
      { others: 'Matches that go nowhere', us: 'Starters, games and safe campus spots to meet' },
    ],
    no: 'Not on most dating apps',
    yes: 'On Kupeed',
  },
  safety: {
    eyebrow: 'Safety',
    title: 'Serious about safety, so you can relax.',
    sub: 'Playful on the outside. Careful on the inside.',
    cards: [
      { title: 'Every student verified', body: 'School email or student ID, checked by a person. ID images are deleted 7 days after review.' },
      {
        title: 'Reports reviewed fast',
        body: 'A real moderator looks at every report, usually within 24 hours. The person you report never knows it was you.',
      },
      { title: 'Hide from anyone', body: 'Exes, course reps, anyone. Hide your profile from specific people, or block in one tap.' },
      { title: 'Safe first meets', body: 'Busy, well-lit campus spots, and a one-tap way to share your plans with a trusted friend.' },
    ],
  },
  more: {
    eyebrow: 'More than matches',
    title: 'Campus life, a little more fun.',
    body: 'Looking for friendship first? That’s an option too. Vote on the question of the day, play games with your matches, and come to Kupeed Socials: real events for verified students.',
    question: { label: 'Question of the day', text: 'Jollof: party or home-made?' },
    game: { label: 'This or That', text: '“You agreed on 4 out of 5!”' },
    socials: { label: 'Kupeed Socials', text: 'Speed-friending, games nights, movie nights. Verified students only.' },
  },
  faq: {
    eyebrow: 'FAQ',
    title: 'Good questions.',
    items: [
      {
        q: 'Who can join?',
        a: 'Current Nile University students who are 18 or older. Everyone is verified with a school email or student ID before they can see anyone.',
      },
      {
        q: 'When does Kupeed launch?',
        a: 'We’re opening to Nile University students soon. Join the waitlist and we’ll email you the moment it opens. Waitlist members get in first.',
      },
      { q: 'Is it free?', a: 'Joining Kupeed is free. If that ever changes, we’ll tell you before it does.' },
      {
        q: 'Is it only for dating?',
        a: 'No. When you set up your profile you choose what you’re looking for: a relationship, getting to know people, or friendship first. Kupeed also has games, a question of the day and campus events.',
      },
      {
        q: 'What happens to my data?',
        a: 'We collect only what we need. Your birth date and school email are never shown to other students, student ID photos are deleted after review, and moderators can’t read your chats. On the waitlist we keep only your email, your year and your 18+ confirmation until we email you at launch. The Privacy Policy has the details.',
      },
    ],
  },
  cta: { title: 'Be first through the door.', body: 'Waitlist members get in first when Kupeed opens.', button: 'Join the waitlist' },
  footer: {
    links: { terms: 'Terms', privacy: 'Privacy', guidelines: 'Community Guidelines', instagram: 'Instagram', tiktok: 'TikTok' },
    disclaimer: `${APP_NAME} is an independent app made for Nile University students and is not run or endorsed by the university.`,
    legalAria: 'Legal and social',
  },
  confirm: {
    title: 'Confirming your spot…',
    done: 'You’re confirmed',
    doneBody: 'Thanks. We’ll email you the moment Kupeed opens.',
    bad: 'This link isn’t valid',
    badBody: 'It may have been used already or copied incorrectly. You can join the waitlist again from the home page.',
    failed: 'We couldn’t confirm that right now. Please try the link again in a moment.',
    home: 'Back to the home page',
    noToken: 'This link is missing something. Please use the link from your email.',
  },
  unsubscribe: {
    title: 'Unsubscribing…',
    done: 'You’ve been unsubscribed',
    doneBody: 'We won’t email you again. If you change your mind, you can join the waitlist again any time.',
    bad: 'This link isn’t valid',
    badBody: 'It may have been copied incorrectly. If you keep getting emails, reply to one and tell us.',
    failed: 'We couldn’t do that right now. Please try the link again in a moment.',
    home: 'Back to the home page',
    noToken: 'This link is missing something. Please use the link from your email.',
  },
} as const;
