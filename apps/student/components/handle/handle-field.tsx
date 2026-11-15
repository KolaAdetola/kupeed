"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { RpcError, checkHandleAvailable, copy, handleProblem, normalizeHandle, suggestHandles } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { Field, inputClass } from "@/app/(flow)/onboarding/fields";
import { cx } from "@/components/ui";

const c = copy.handle;

export type HandleState = "empty" | "checking" | "ok" | "bad";

/**
 * The handle box: rules text, a debounced availability check and a few ideas from the first name.
 * `state` tells the screen whether Save / Continue may be pressed. The database checks again on save.
 */
export function HandleField({
  value,
  onChange,
  onState,
  firstName,
  current,
}: {
  value: string;
  onChange: (v: string) => void;
  onState: (s: HandleState) => void;
  firstName?: string;
  /** The handle they already have: it counts as free for them. */
  current?: string | null;
}) {
  const id = useId();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [state, setState] = useState<HandleState>("empty");
  const seq = useRef(0);
  const handle = normalizeHandle(value);

  useEffect(() => {
    const mine = ++seq.current;
    const set = (s: HandleState, m: { ok: boolean; text: string } | null) => {
      if (seq.current !== mine) return;
      setState(s);
      setMessage(m);
      onState(s);
    };
    if (handle === "") return set("empty", null);
    if (current && handle === current) return set("ok", { ok: true, text: c.available });
    const problem = handleProblem(handle);
    if (problem) return set("bad", { ok: false, text: c.problems[problem] });
    set("checking", { ok: true, text: c.checking });
    const t = setTimeout(async () => {
      try {
        const r = await checkHandleAvailable(getSupabase(), handle);
        if (r.available) set("ok", { ok: true, text: c.available });
        else set("bad", { ok: false, text: c.problems[r.reason ?? "unavailable"] });
      } catch (e) {
        // A failed check never blocks silently: say so, and the save will still be checked by the database.
        const limited = e instanceof RpcError && e.hint === "rate_limited";
        set("bad", { ok: false, text: limited ? c.find.rateLimited : c.me.failed });
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onState is a setter from the parent
  }, [handle, current]);

  const ideas = firstName ? suggestHandles(firstName).filter((s) => s !== handle) : [];

  return (
    <div className="flex flex-col gap-3">
      <Field label={c.label} htmlFor={id} hint={c.rules}>
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-lg font-bold text-muted">@</span>
          <input
            id={id}
            value={value.replace(/^@+/, "")}
            onChange={(e) => onChange(e.target.value)}
            maxLength={21}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            inputMode="text"
            aria-describedby={`${id}-status`}
            aria-invalid={state === "bad"}
            className={cx(inputClass, "pl-9")}
          />
        </div>
        <p id={`${id}-status`} role="status" aria-live="polite" className={cx("flex min-h-5 items-center gap-1.5 text-sm font-semibold", message && (message.ok ? "text-mint-text" : "text-coral-text"))}>
          {state === "checking" && <Loader2 aria-hidden className="size-4 animate-spin" />}
          {state === "ok" && <Check aria-hidden className="size-4" />}
          {message?.text}
        </p>
      </Field>
      {ideas.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold tracking-wider text-muted uppercase">{c.suggestions}</span>
          <div className="flex flex-wrap gap-2">
            {ideas.map((s) => (
              <button key={s} type="button" onClick={() => onChange(s)} className="min-h-11 rounded-full bg-sunk px-4 text-sm font-bold ring-2 ring-outline">
                @{s}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
