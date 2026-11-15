"use client";

import { useCallback, useEffect, useState } from "react";
import { AtSign, Copy, Pencil, QrCode as QrIcon, Share2 } from "lucide-react";
import { RpcError, copy, friendlyError, handleLink, loadMyHandle, normalizeHandle, setMyHandle } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { BottomSheet } from "@/components/bottom-sheet";
import { useToast } from "@/components/toast";
import { Button, ErrorNote } from "@/components/ui";
import { appOrigin } from "@/lib/features";
import { HandleField, type HandleState } from "./handle-field";
import { QrCode } from "./qr-code";

const c = copy.handle;
type Mine = Awaited<ReturnType<typeof loadMyHandle>>;

const action = "flex min-h-11 items-center gap-2 rounded-full bg-sunk px-4 text-sm font-bold ring-2 ring-outline";

/** On the Me tab: your @handle, ways to share it, and the 30-day change rule. With no handle yet it's a quiet prompt to pick one. */
export function HandleCard({ userId, firstName }: { userId: string; firstName: string }) {
  const [mine, setMine] = useState<Mine | null>(null);
  const [sheet, setSheet] = useState<"edit" | "qr" | null>(null);
  const { show, region } = useToast();

  const load = useCallback(() => {
    loadMyHandle(getSupabase(), userId).then(setMine, () => {});
  }, [userId]);
  useEffect(load, [load]);

  if (!mine) return null;
  const link = mine.handle ? handleLink(appOrigin(), mine.handle) : "";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      show(c.me.copied);
    } catch {
      show(c.me.failed);
    }
  }

  async function share() {
    if (!mine?.handle) return;
    if (typeof navigator.share !== "function") return copyLink();
    try {
      await navigator.share({ title: c.me.shareTitle(firstName), text: c.me.shareText(mine.handle), url: link });
    } catch (e) {
      // Closing the share sheet is not an error.
      if ((e as { name?: string }).name !== "AbortError") await copyLink();
    }
  }

  return (
    <>
      <section aria-label={c.title} className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-soft">
        {mine.handle ? (
          <>
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-sunny text-ink-fixed">
                <AtSign aria-hidden className="size-5" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-xs font-bold tracking-wider text-muted uppercase">{c.title}</span>
                <span className="font-display truncate text-xl font-bold">@{mine.handle}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={share} className={action}>
                <Share2 aria-hidden className="size-4" /> {c.me.share}
              </button>
              <button type="button" onClick={copyLink} className={action}>
                <Copy aria-hidden className="size-4" /> {c.me.copy}
              </button>
              <button type="button" onClick={() => setSheet("qr")} className={action}>
                <QrIcon aria-hidden className="size-4" /> {c.me.qr}
              </button>
              <button type="button" onClick={() => setSheet("edit")} className={action}>
                <Pencil aria-hidden className="size-4" /> {c.me.edit}
              </button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => setSheet("edit")} className="flex min-h-14 items-center gap-3 text-left">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-sunny text-ink-fixed">
              <AtSign aria-hidden className="size-5" />
            </span>
            <span className="flex flex-1 flex-col">
              <span className="font-bold">{c.nudge.title}</span>
              <span className="text-sm text-muted">{c.nudge.body}</span>
            </span>
          </button>
        )}
      </section>

      {sheet === "qr" && mine.handle && (
        <BottomSheet title={c.me.qrTitle} onClose={() => setSheet(null)}>
          <div className="flex flex-col items-center gap-4 pb-4">
            <QrCode value={link} label={c.me.qrAlt(mine.handle)} className="w-full max-w-64" />
            <p className="font-display text-xl font-bold">@{mine.handle}</p>
          </div>
        </BottomSheet>
      )}

      {sheet === "edit" && (
        <EditSheet
          mine={mine}
          firstName={firstName}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            load();
            show(c.me.saved);
          }}
        />
      )}
      {region}
    </>
  );
}

function EditSheet({ mine, firstName, onClose, onSaved }: { mine: Mine; firstName: string; onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState(mine.handle ?? "");
  const [state, setState] = useState<HandleState>("empty");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = Boolean(mine.handle && mine.canChangeAfter);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await setMyHandle(getSupabase(), normalizeHandle(value));
      onSaved();
    } catch (e) {
      const hint = e instanceof RpcError ? e.hint : undefined;
      setError(hint === "too_soon" ? c.me.tooSoon : hint === "unavailable" ? c.problems.unavailable : hint === "invalid_handle" ? c.rules : friendlyError(e, c.me.failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={mine.handle ? c.me.edit : c.me.pick}
      onClose={onClose}
      footer={
        <Button onClick={save} disabled={busy || locked || state !== "ok" || normalizeHandle(value) === mine.handle}>
          {busy ? c.me.saving : c.me.save}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        {locked && mine.canChangeAfter ? (
          <p className="rounded-2xl bg-sunk p-4 text-sm font-semibold">
            {c.me.tooSoon} {c.changeAfter(mine.canChangeAfter.toLocaleDateString("en-NG", { day: "numeric", month: "long" }))}
          </p>
        ) : (
          <HandleField value={value} onChange={setValue} onState={setState} firstName={firstName} current={mine.handle} />
        )}
        <p className="text-sm text-muted">{c.changeNote}</p>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </BottomSheet>
  );
}
