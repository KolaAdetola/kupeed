"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { LEGAL_PATHS, copy } from "@campus/shared";

const c = copy.legal;
const linkClass = "font-bold text-coral-text underline underline-offset-4";

/** A real checkbox (keyboard and screen-reader friendly) drawn bigger. Unticked uses ring-outline, ticked mint. */
export function ConsentCheckbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-card p-4 shadow-soft">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-card ring-2 ring-outline peer-checked:bg-mint peer-checked:ring-mint peer-focus-visible:ring-4 peer-focus-visible:ring-indigo dark:peer-focus-visible:ring-ink [&_svg]:opacity-0 peer-checked:[&_svg]:opacity-100"
      >
        <Check className="size-4 text-ink-fixed" strokeWidth={3} />
      </span>
      <span className="text-sm leading-relaxed">{children}</span>
    </label>
  );
}

/** "I'm 18 or older, and I agree to the Terms, Community Guidelines and Privacy Policy", with the links. */
export function AgreeToLegalLabel() {
  const link = (d: "terms" | "guidelines" | "privacy") => (
    <a href={LEGAL_PATHS[d]} target="_blank" rel="noopener" className={linkClass}>
      {c.docs[d].short}
    </a>
  );
  return (
    <>
      {c.consent.prefix}
      {link("terms")}
      {c.consent.comma}
      {link("guidelines")}
      {c.consent.and}
      {link("privacy")}
      <span className="mt-1 block text-muted">{c.consent.summary}</span>
    </>
  );
}
