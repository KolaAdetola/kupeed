import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { copy } from "@campus/shared";
import type { ReactNode } from "react";

/** The header every Safety centre screen shares: a back button and a title. Plain and calm. */
export function SafetyHeader({ title, back, icon }: { title: string; back: string; icon?: ReactNode }) {
  return (
    <header className="flex items-center gap-3">
      <Link
        href={back}
        aria-label={copy.safetyCentre.back}
        className="flex size-12 shrink-0 items-center justify-center rounded-full bg-card text-indigo shadow-soft dark:text-ink"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      {icon}
      <h1 className="font-display text-2xl font-bold text-indigo dark:text-ink">{title}</h1>
    </header>
  );
}
