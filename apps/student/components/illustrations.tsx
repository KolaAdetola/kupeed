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

export function GrassScene() {
  return (
    <div className="relative h-64 w-full overflow-hidden rounded-[36px] bg-mint-tint" aria-hidden>
      <div className="absolute top-6 right-8 size-16 rounded-full bg-sunny" />
      <Sparkle className="absolute top-10 left-10 size-6 animate-float" />
      <div className="absolute -right-5 -bottom-10 -left-5 h-36 rounded-t-[50%] bg-mint" />
      <svg viewBox="0 0 240 120" className="absolute bottom-10 left-1/2 w-56 -translate-x-1/2">
        <rect x="40" y="62" width="140" height="44" rx="22" fill="#FF6B57" />
        <circle cx="196" cy="70" r="28" fill="#8D5A3B" />
        <path d="M170 62 C172 38 224 36 224 62 C216 52 182 52 170 62Z" fill="#1E1B4B" />
        <path d="M186 74 q4 -3 8 0 M200 74 q4 -3 8 0" stroke="#1E1B4B" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M190 84 Q198 90 206 84" stroke="#1E1B4B" strokeWidth="3" fill="none" strokeLinecap="round" />
        <rect x="0" y="80" width="56" height="18" rx="9" fill="#2D2A6E" />
      </svg>
    </div>
  );
}
