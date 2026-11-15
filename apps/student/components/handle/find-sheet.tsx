"use client";

import { useState } from "react";
import { RpcError, copy, findByHandle, friendlyError, normalizeHandle, type HandleCard } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { Button, ErrorNote } from "@/components/ui";
import { inputClass } from "@/app/(flow)/onboarding/fields";
import { HandleResult } from "./handle-result";

const c = copy.handle.find;

/** "Find by handle": an exact handle in, at most one small card out. A partial handle finds nothing, by design. */
export function FindSheet({ onClose }: { onClose: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ card: HandleCard | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const handle = normalizeHandle(value);
    if (!handle) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult({ card: await findByHandle(getSupabase(), handle) });
    } catch (err) {
      const limited = err instanceof RpcError && err.hint === "rate_limited";
      setError(limited ? c.rateLimited : friendlyError(err, c.failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet title={c.title} onClose={onClose}>
      <div className="flex flex-col gap-4 pb-2">
        <p className="text-muted">{c.body}</p>
        <form onSubmit={search} className="flex flex-col gap-3">
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-lg font-bold text-muted">@</span>
            <input
              aria-label={copy.handle.label}
              value={value.replace(/^@+/, "")}
              onChange={(e) => {
                setValue(e.target.value);
                setResult(null);
              }}
              placeholder={c.placeholder}
              maxLength={21}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              className={`${inputClass} pl-9`}
            />
          </div>
          <Button type="submit" disabled={busy || normalizeHandle(value).length < 3}>
            {busy ? c.searching : c.search}
          </Button>
        </form>
        {error && <ErrorNote>{error}</ErrorNote>}
        {result &&
          (result.card ? (
            <HandleResult key={result.card.user_id} card={result.card} />
          ) : (
            <p role="status" className="rounded-2xl bg-sunk p-4 text-sm font-semibold">
              {c.empty}
            </p>
          ))}
      </div>
    </BottomSheet>
  );
}
