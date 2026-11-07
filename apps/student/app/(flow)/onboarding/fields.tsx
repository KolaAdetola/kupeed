"use client";

import { createContext, use, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cx } from "@/components/ui";

/** Same look as the sign-in inputs. */
export const inputClass =
  "h-14 w-full rounded-input border-2 border-line bg-card px-4 text-base outline-none focus:border-indigo focus:ring-4 focus:ring-coral-tint disabled:opacity-60 dark:focus:border-muted";

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** A group label for chip choices (a fieldset, so screen readers announce it). */
export function ChoiceGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2.5">{children}</div>
    </fieldset>
  );
}

export function Chip({
  selected,
  onClick,
  children,
  disabled,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "font-display inline-flex min-h-12 items-center gap-2 rounded-full px-5 text-base font-semibold transition-transform active:scale-95 disabled:opacity-50",
        selected ? "bg-indigo text-cream shadow-chunky-indigo" : "bg-card text-ink ring-2 ring-outline",
      )}
    >
      {selected && <Check aria-hidden className="size-4" />}
      {children}
    </button>
  );
}

export function Toggle({
  label,
  note,
  checked,
  onChange,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex min-h-14 items-center gap-3 rounded-2xl bg-card px-4 py-3 shadow-soft">
      <span className="flex flex-1 flex-col">
        <span className="font-bold">{label}</span>
        {note && <span className="text-xs text-muted">{note}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cx("relative h-8 w-13 shrink-0 rounded-full transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']", checked ? "bg-mint" : "bg-outline")}
      >
        <span className={cx("absolute top-1 size-6 rounded-full bg-white transition-all", checked ? "left-6" : "left-1")} />
      </button>
    </div>
  );
}

/** Steps are full pages in onboarding (h1). Inside a bottom sheet they're a subsection, so they render h2. */
export const HeadingLevel = createContext<"h1" | "h2">("h1");

export function StepHeading({ title, body }: { title: string; body: string }) {
  const level = use(HeadingLevel);
  const style = "font-display text-3xl leading-tight font-bold text-indigo dark:text-ink";
  return (
    <div className="flex flex-col gap-2">
      {level === "h1" ? <h1 className={style}>{title}</h1> : <h2 className={style}>{title}</h2>}
      <p className="text-muted">{body}</p>
    </div>
  );
}
