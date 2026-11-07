/* Flat campus doodles from the style guide. Decorative unless labelled. */

export function Heart({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M12 21C4 15 2 10 5 7c2.5-2.5 5.5-1.5 7 1 1.5-2.5 4.5-3.5 7-1 3 3 1 8-7 14z" fill="#FF6B57" />
    </svg>
  );
}

export function Sparkle({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" fill="#FFC94D" />
    </svg>
  );
}

type CharacterProps = { body: string; skin: string; hair?: "short" | "puffs"; className?: string; label?: string };

export function Character({ body, skin, hair = "short", className, label }: CharacterProps) {
  return (
    <svg
      viewBox="0 0 110 150"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <rect x="18" y="74" width="74" height="80" rx="34" fill={body} />
      <circle cx="55" cy="46" r="28" fill={skin} />
      {hair === "puffs" ? (
        <>
          <path d="M26 50 C20 14 90 14 84 50 C84 34 26 34 26 50Z" fill="#2D2A6E" />
          <circle cx="26" cy="54" r="9" fill="#2D2A6E" />
          <circle cx="84" cy="54" r="9" fill="#2D2A6E" />
        </>
      ) : (
        <path d="M27 42 C28 18 82 14 83 42 C76 30 40 30 27 42Z" fill="#1E1B4B" />
      )}
      <circle cx="46" cy="50" r="3" fill="#1E1B4B" />
      <circle cx="64" cy="50" r="3" fill="#1E1B4B" />
      <path d="M48 60 Q55 66 62 60" stroke="#1E1B4B" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}
