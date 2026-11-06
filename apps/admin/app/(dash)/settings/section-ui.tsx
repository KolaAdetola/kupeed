"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Success or error line shown at the top of a section after saving. */
export function Message({ ok, error }: { ok?: string | null; error?: string | null }) {
  if (error) {
    return (
      <p role="alert" className="rounded-md bg-coral-tint p-3 text-sm font-semibold text-ink-fixed">
        {error}
      </p>
    );
  }
  if (ok) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-md bg-mint-tint p-3 text-sm font-semibold text-ink-fixed">
        <Check aria-hidden className="size-4" /> {ok}
      </p>
    );
  }
  return null;
}

export function Intro({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

/** Row container used for each editable item. */
export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={cn("flex flex-col gap-3 rounded-2xl bg-sunk p-4", className)}>{children}</li>;
}

export function Checkbox({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={cn("flex items-center gap-2.5 text-sm font-semibold", disabled && "opacity-60")}>
      <input type="checkbox" className="size-4" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}
