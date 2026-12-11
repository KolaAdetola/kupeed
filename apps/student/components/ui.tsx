import type { ButtonHTMLAttributes, ReactNode } from "react";
import { BadgeCheck, Clock, ShieldAlert } from "lucide-react";
import type { VerificationStatus } from "@campus/shared";
import { Sparkle } from "@/components/illustrations";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

// ---- Buttons ---------------------------------------------------------------

type Variant = "primary" | "secondary" | "trust" | "ghost";

const VARIANTS: Record<Variant, string> = {
  // Coral carries Ink text (white on coral fails contrast).
  primary: "bg-coral text-ink-fixed shadow-chunky-coral active:translate-y-1 active:shadow-[0_1px_0_var(--color-coral-deep)]",
  secondary:
    "bg-card text-indigo shadow-[inset_0_0_0_2.5px_var(--color-indigo),0_5px_0_var(--color-indigo)] active:translate-y-1 dark:text-ink dark:shadow-[inset_0_0_0_2.5px_#a9a6d6,0_5px_0_#0e0c2a]",
  trust: "bg-indigo text-cream shadow-chunky-indigo active:translate-y-1",
  ghost: "bg-transparent text-indigo underline underline-offset-4 dark:text-ink",
};

/** Class string for anything that should look like a button (e.g. a Link). */
export function buttonClass(variant: Variant = "primary", extra?: string, compact = false) {
  return cx(
    "font-display inline-flex w-full items-center justify-center gap-2.5 px-6 font-semibold transition-transform",
    // compact: the 52px, 20px-radius buttons on the profile view
    compact ? "h-[52px] rounded-[20px] text-base" : "h-14 rounded-button text-lg",
    "disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none disabled:active:translate-y-0",
    VARIANTS[variant],
    extra,
  );
}

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

// ---- Trust badges -----------------------------------------------------------

export function VerifiedBadge({ bounce = false, label = "Verified student" }: { bounce?: boolean; label?: string }) {
  return (
    <span
      className={cx(
        "relative inline-flex items-center gap-1.5 rounded-full bg-card py-1 pr-3 pl-1 text-xs font-bold text-ink shadow-soft",
        bounce && "animate-badge-bounce",
      )}
    >
      <BadgeCheck aria-hidden className="size-5 fill-mint text-ink-fixed" />
      {label}
      {/* Sparkles twinkle around a badge that's being celebrated (plain CSS, transform and opacity). */}
      {bounce && (
        <>
          <Sparkle className="twinkle absolute -top-2 -right-1.5 size-3.5" />
          <Sparkle className="twinkle absolute -bottom-1.5 left-4 size-2.5 [animation-delay:0.55s]" />
          <Sparkle className="twinkle absolute -top-1.5 left-1 size-2.5 [animation-delay:1.05s]" />
        </>
      )}
    </span>
  );
}

export function VerificationPill({ status }: { status: VerificationStatus }) {
  const map: Record<VerificationStatus, { label: string; cls: string; icon: ReactNode }> = {
    verified: { label: "Verified student", cls: "bg-mint-tint text-ink-fixed", icon: <BadgeCheck className="size-4" /> },
    pending: { label: "Verification pending", cls: "bg-sunny-tint text-ink-fixed", icon: <Clock className="size-4" /> },
    unverified: { label: "Not verified yet", cls: "bg-lilac text-indigo", icon: <ShieldAlert className="size-4" /> },
    reupload_requested: { label: "Needs re-upload", cls: "bg-coral-tint text-coral-deep", icon: <ShieldAlert className="size-4" /> },
    rejected: { label: "Not verified", cls: "bg-coral-tint text-coral-deep", icon: <ShieldAlert className="size-4" /> },
  };
  const m = map[status];
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold", m.cls)}>
      <span aria-hidden>{m.icon}</span>
      {m.label}
    </span>
  );
}

// ---- Stickers ---------------------------------------------------------------

const STICKER_COLORS = ["bg-sunny", "bg-mint-tint", "bg-coral-tint", "bg-lilac"];
const TILTS = ["-rotate-2", "rotate-2", "-rotate-1", "rotate-3"];

export function Sticker({ label, index = 0, muted = false }: { label: string; index?: number; muted?: boolean }) {
  return (
    <span
      className={cx(
        "font-display inline-flex items-center rounded-xl px-3 py-1.5 text-sm font-semibold",
        // Coloured stickers sit on a fixed bright background, so they take the fixed dark ink.
        // Muted (unselected) ones sit on the card, which changes with the theme, so they take the
        // theme's own ink and a visible outline. Never both text colours on one element.
        muted ? "bg-card text-ink ring-2 ring-outline" : cx("text-ink-fixed", STICKER_COLORS[index % 4], TILTS[index % 4]),
      )}
    >
      {label}
    </span>
  );
}

// ---- Misc -------------------------------------------------------------------

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-card bg-card p-4 shadow-soft", className)}>{children}</div>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-16 text-muted">
      <span className="size-3 animate-bounce rounded-full bg-coral [animation-delay:-0.3s]" />
      <span className="size-3 animate-bounce rounded-full bg-sunny [animation-delay:-0.15s]" />
      <span className="size-3 animate-bounce rounded-full bg-mint" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-2xl bg-coral-tint px-4 py-3 text-sm font-semibold text-ink-fixed">
      {children}
    </p>
  );
}
