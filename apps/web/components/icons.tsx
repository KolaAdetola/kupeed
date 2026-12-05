// Small inline icons: no icon library, so none of it is downloaded as JavaScript. All are decorative (aria-hidden).

type P = { className?: string };
const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const CheckIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M4.5 12.5l5 5 10-11" />
  </svg>
);
export const XIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const PlusIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const ShieldCheckIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 3l7.5 3v5.5c0 4.6-3.1 8.3-7.5 9.5-4.4-1.2-7.5-4.9-7.5-9.5V6L12 3z" />
    <path d="M8.5 12l2.5 2.5 4.5-5" />
  </svg>
);
export const FlagIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M5 21V4m0 0h11l-2 4 2 4H5" />
  </svg>
);
export const EyeOffIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M3 3l18 18M10.6 5.2A9.6 9.6 0 0112 5c5 0 8.5 4.2 9.5 7-.4 1.1-1.3 2.6-2.7 3.9M6.4 6.5C4.4 7.8 3 10 2.5 12c1 2.8 4.5 7 9.5 7 1.4 0 2.7-.3 3.8-.9M9.9 9.9a3 3 0 004.2 4.2" />
  </svg>
);
export const MapPinIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </svg>
);
export const BadgeCheckIcon = ({ className = "size-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 2.5l2.4 1.7 2.9-.2 1 2.8 2.4 1.7-.9 2.8.9 2.8-2.4 1.7-1 2.8-2.9-.2L12 21.5l-2.4-1.7-2.9.2-1-2.8L3.3 15.5l.9-2.8-.9-2.8 2.4-1.7 1-2.8 2.9.2L12 2.5z" fill="currentColor" />
    <path d="M8.3 12.2l2.5 2.5 4.9-5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const SparkleIcon = ({ className = "size-6" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" fill="currentColor" />
  </svg>
);
export const HeartIcon = ({ className = "size-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 21C4 15 2 10 5 7c2.5-2.5 5.5-1.5 7 1 1.5-2.5 4.5-3.5 7-1 3 3 1 8-7 14z" fill="currentColor" />
  </svg>
);
export const InstagramIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" />
  </svg>
);
export const TikTokIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M14 3v11.5a3.5 3.5 0 11-3.5-3.5M14 3c.3 2.6 2 4.3 4.5 4.5" />
  </svg>
);
export const SnapchatIcon = ({ className = "size-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 3.5c2.6 0 4.5 1.9 4.5 4.7 0 .8-.1 1.6-.1 2.2.5.3 1.1.3 1.6.1.3.7-.4 1.3-1.2 1.6.3 1.4 1.3 2.5 2.7 3-.5.7-1.4 1.1-2.5 1.2-.3.7-.7 1.2-1.4 1.2-.8 0-1.9-.6-3.6-.6s-2.8.6-3.6.6c-.7 0-1.1-.5-1.4-1.2-1.1-.1-2-.5-2.5-1.2 1.4-.5 2.4-1.6 2.7-3-.8-.3-1.5-.9-1.2-1.6.5.2 1.1.2 1.6-.1 0-.6-.1-1.4-.1-2.2 0-2.8 1.9-4.7 4.5-4.7z" />
  </svg>
);
export const MenuIcon = ({ className = "size-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);
export const ChatBubbleIcon = ({ className = "size-6" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M5 4h14a3 3 0 013 3v7a3 3 0 01-3 3h-6l-5 4v-4H5a3 3 0 01-3-3V7a3 3 0 013-3z" fill="currentColor" />
  </svg>
);
