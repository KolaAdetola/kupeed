"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";

/**
 * A brief confirmation that fades on its own ("Saved"). The live region is always on the
 * page and only its content changes, which is what makes screen readers announce it.
 */
export function useToast(durationMs = 2400): { show: (message: string) => void; region: ReactNode } {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const show = useCallback(
    (next: string) => {
      window.clearTimeout(timer.current);
      setMessage(next);
      timer.current = window.setTimeout(() => setMessage(null), durationMs);
    },
    [durationMs],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const region = (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[60] flex justify-center px-4"
    >
      {message && (
        <span className="animate-badge-bounce flex items-center gap-2 rounded-full bg-indigo px-5 py-3 font-bold text-cream shadow-lifted">
          <Check aria-hidden className="size-5 text-mint" />
          {message}
        </span>
      )}
    </div>
  );

  return { show, region };
}
