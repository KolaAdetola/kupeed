"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Lock, Plus, Trash2 } from "lucide-react";
import { BUCKETS, MEMORY_PAGE_SIZE, WALL_TILTS, copy, deleteMemory, formatCoupleDate, loadMemories, type CoupleMemory } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { useCoupleHome } from "@/components/couples/use-couple-home";
import { useToast } from "@/components/toast";
import { Button, ErrorNote, Spinner, cx } from "@/components/ui";
import dynamic from "next/dynamic";

// Loaded the first time it's opened, so it isn't part of this page's first download.
const AddMemorySheet = dynamic(() => import("@/components/couples/add-memory-sheet").then((m) => m.AddMemorySheet), { ssr: false });

const c = copy.couples.memories;

/**
 * 10c: the memories wall. Polaroid-style photo cards and tilted sticky notes, two columns, newest first. Photos load
 * lazily and in pages. With a couple id it's the kept copy after Couples mode ended: you can look, not add.
 */
export function MemoriesWall({ coupleId }: { coupleId?: string }) {
  const { home, status, me, retry } = useCoupleHome(coupleId);
  const [items, setItems] = useState<CoupleMemory[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const { show, region } = useToast();

  const id = home?.couple.id;
  const urls = useSignedUrls(items.map((m) => m.storage_path), BUCKETS.coupleMemories);

  const loadPage = useCallback(
    async (p: number, replace = false) => {
      if (!id) return;
      try {
        const rows = await loadMemories(getSupabase(), id, p);
        setItems((cur) => (replace ? rows : [...cur, ...rows]));
        setPage(p);
        setMore(rows.length === MEMORY_PAGE_SIZE);
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch once we know the couple
    if (id) loadPage(0, true);
  }, [id, loadPage]);

  async function remove(m: CoupleMemory) {
    setBusy(m.id);
    try {
      await deleteMemory(getSupabase(), m);
      setItems((cur) => cur.filter((x) => x.id !== m.id));
      show(c.deleted);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  if (status === "loading") return <Spinner />;
  if (status === "error") {
    return (
      <div className="flex flex-col gap-4 pt-6">
        <ErrorNote>{copy.couples.loadFailed}</ErrorNote>
        <Button onClick={retry}>{copy.couples.retry}</Button>
      </div>
    );
  }
  if (status === "none" || !home || !me) {
    return (
      <div className="flex flex-col items-start gap-4 pt-6">
        <p className="text-muted">{copy.couples.card.ended}</p>
        <Link href="/today" className="font-bold text-indigo underline underline-offset-4 dark:text-ink">
          {copy.couples.home.backToToday}
        </Link>
      </div>
    );
  }

  const active = home.couple.status === "active";
  const back = active ? "/us" : `/matches/${home.couple.match_id}`;

  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-center gap-3">
        <Link href={back} aria-label={copy.safetyCentre.back} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-card text-indigo shadow-soft dark:text-ink">
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="flex-1 font-display text-2xl font-bold text-indigo dark:text-ink">{c.title}</h1>
        {active && (
          <button
            type="button"
            aria-label={c.add}
            aria-haspopup="dialog"
            onClick={() => setAdding(true)}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-coral text-ink-fixed shadow-chunky-coral active:translate-y-1"
          >
            <Plus aria-hidden className="size-6" />
          </button>
        )}
      </header>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Lock aria-hidden className="size-3.5" />
        {c.private}
      </p>
      {!active && home.couple.memories_keep_until && <p className="text-sm text-muted">{c.readOnly(formatCoupleDate(home.couple.memories_keep_until))}</p>}

      {failed && <ErrorNote>{copy.couples.errors.failed}</ErrorNote>}
      {loading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <p className="pt-6 text-muted">{c.empty}</p>
      ) : (
        <ul className="columns-2 gap-3 pt-2">
          {items.map((m, i) => {
            const tilt = WALL_TILTS[i % WALL_TILTS.length];
            const src = m.storage_path ? urls[m.storage_path] : undefined;
            const mine = m.author_id === me;
            return (
              <li key={m.id} className="mb-4 break-inside-avoid" style={{ transform: `rotate(${tilt}deg)` }}>
                {m.kind === "photo" ? (
                  <figure className="bg-white p-2 pb-3 text-ink-fixed shadow-soft">
                    <div className="aspect-square w-full bg-sunny-tint">
                      {src && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={src} alt={c.photoAlt(m.caption)} loading="lazy" decoding="async" className="size-full object-cover" />
                      )}
                    </div>
                    <figcaption className="mt-2 flex flex-col">
                      {m.caption && <span className="font-display text-sm leading-tight font-semibold">{m.caption}</span>}
                      <span className="text-[11px] text-ink-fixed/70">{formatCoupleDate(m.memory_date)}</span>
                    </figcaption>
                  </figure>
                ) : (
                  <figure className="bg-sunny-tint p-3 text-ink-fixed shadow-soft">
                    <blockquote className="text-sm leading-snug">“{m.caption}”</blockquote>
                    <figcaption className="mt-2 text-[11px] text-ink-fixed/70">{formatCoupleDate(m.memory_date)}</figcaption>
                  </figure>
                )}
                {active && mine && (
                  <button
                    type="button"
                    disabled={busy === m.id}
                    aria-label={c.deleteLabel(m.caption ?? formatCoupleDate(m.memory_date))}
                    onClick={() => remove(m)}
                    className={cx("mt-1 flex min-h-11 items-center gap-1 px-1 text-xs font-bold text-muted underline-offset-4 hover:underline disabled:opacity-60")}
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                    {c.delete}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {more && (
        <Button variant="secondary" onClick={() => loadPage(page + 1)}>
          {c.loadMore}
        </Button>
      )}

      {adding && id && (
        <AddMemorySheet
          coupleId={id}
          meId={me}
          onClose={() => setAdding(false)}
          onSaved={() => {
            show(c.saved);
            loadPage(0, true);
          }}
        />
      )}
      {region}
    </div>
  );
}
