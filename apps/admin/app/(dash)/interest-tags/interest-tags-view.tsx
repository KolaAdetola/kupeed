"use client";

import { useCallback, useEffect, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import {
  INTEREST_LABEL_MAX,
  RpcError,
  adminCopy,
  adminDeleteInterestTag,
  adminInterestTags,
  adminMergeInterestTags,
  adminReorderInterestCategories,
  adminReorderInterestTags,
  adminSaveInterestCategory,
  adminSaveInterestTag,
  adminSetInterestTagStatus,
  moveItem,
  type AdminInterestCategory,
  type AdminInterestTag,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { Intro, Message } from "../settings/section-ui";
import { cn } from "@/lib/utils";

const t = adminCopy.interestTags;

/** Turns a refused save into words (the database puts the reason in the error's hint). */
function problemText(e: unknown) {
  const hint = e instanceof RpcError ? e.hint : undefined;
  return (hint && t.problems[hint]) || t.failed;
}

export function InterestTagsView() {
  const staff = useStaff();
  const [data, setData] = useState<{ categories: AdminInterestCategory[]; tags: AdminInterestTag[] } | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await adminInterestTags(getSupabase()));
    } catch {
      setError(t.loadFailed);
    }
  }, []);

  useEffect(() => {
    if (staff.role !== "admin") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load, staff.role]);

  /** Runs one change, shows the result and reloads. */
  const run = useCallback(
    async (action: () => Promise<unknown>, success: string | ((r: unknown) => string) = t.saved) => {
      setBusy(true);
      setOk(null);
      setError(null);
      try {
        const r = await action();
        setOk(typeof success === "string" ? success : success(r));
        await load();
        return true;
      } catch (e) {
        setError(problemText(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  if (staff.role !== "admin") {
    return (
      <>
        <PageHeader title={t.title} />
        <Intro>{t.adminsOnly}</Intro>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <div className="flex flex-col gap-6">
        <Message ok={ok} error={error} />
        {!data ? (
          error ? null : <p className="text-muted">Loading…</p>
        ) : (
          <>
            <CategoriesPanel categories={data.categories} busy={busy} run={run} />
            <AddTag categories={data.categories} busy={busy} run={run} />
            {data.categories.map((cat) => (
              <CategoryTags
                key={cat.id}
                category={cat}
                categories={data.categories}
                tags={data.tags.filter((x) => x.category_id === cat.id).sort((a, b) => a.sort_order - b.sort_order)}
                allTags={data.tags}
                busy={busy}
                run={run}
              />
            ))}
          </>
        )}
      </div>
    </>
  );
}

type Run = (action: () => Promise<unknown>, success?: string | ((r: unknown) => string)) => Promise<boolean>;

/** Native drag-and-drop for a mouse, with the arrow buttons as the keyboard and touch way to do the same. */
function useDragOrder(onDrop: (from: number, to: number) => void) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  return {
    dragging,
    over,
    rowProps: (i: number) => ({
      draggable: true,
      onDragStart: (e: DragEvent) => {
        setDragging(i);
        e.dataTransfer.effectAllowed = "move";
      },
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        setOver(i);
      },
      onDragLeave: () => setOver((o) => (o === i ? null : o)),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        if (dragging !== null && dragging !== i) onDrop(dragging, i);
        setDragging(null);
        setOver(null);
      },
      onDragEnd: () => {
        setDragging(null);
        setOver(null);
      },
    }),
  };
}

function OrderButtons({ label, index, count, busy, onMove }: { label: string; index: number; count: number; busy: boolean; onMove: (to: number) => void }) {
  return (
    <span className="flex gap-1">
      <Button type="button" size="icon" variant="ghost" aria-label={t.moveUp(label)} disabled={busy || index === 0} onClick={() => onMove(index - 1)}>
        <ArrowUp aria-hidden />
      </Button>
      <Button type="button" size="icon" variant="ghost" aria-label={t.moveDown(label)} disabled={busy || index === count - 1} onClick={() => onMove(index + 1)}>
        <ArrowDown aria-hidden />
      </Button>
    </span>
  );
}

// ---- Categories ------------------------------------------------------------------------------------------------------
function CategoriesPanel({ categories, busy, run }: { categories: AdminInterestCategory[]; busy: boolean; run: Run }) {
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState<{ id: number; label: string } | null>(null);
  const reorder = (from: number, to: number) => {
    const ids = moveItem(categories, from, to).map((c) => c.id);
    run(() => adminReorderInterestCategories(getSupabase(), ids));
  };
  const drag = useDragOrder(reorder);

  return (
    <section aria-labelledby="cat-title" className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft">
      <div className="flex flex-col gap-1">
        <h2 id="cat-title" className="font-display text-xl font-semibold">{t.categories}</h2>
        <Intro>
          {t.categoriesHint} {t.dragHint}
        </Intro>
      </div>
      <ol className="flex flex-col gap-1.5">
        {categories.map((cat, i) => (
          <li
            key={cat.id}
            {...drag.rowProps(i)}
            className={cn("flex flex-wrap items-center gap-2 rounded-xl bg-sunk px-3 py-2", drag.over === i && "ring-2 ring-primary", drag.dragging === i && "opacity-50")}
          >
            <GripVertical aria-hidden className="size-4 cursor-grab text-muted" />
            {editing?.id === cat.id ? (
              <form
                className="flex flex-1 flex-wrap items-center gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await run(() => adminSaveInterestCategory(getSupabase(), cat.id, editing.label))) setEditing(null);
                }}
              >
                <Input
                  aria-label={t.categoryName}
                  value={editing.label}
                  maxLength={INTEREST_LABEL_MAX}
                  onChange={(e) => setEditing({ id: cat.id, label: e.target.value })}
                  className="h-9 max-w-xs flex-1"
                  autoFocus
                />
                <Button type="submit" size="sm" disabled={busy}>{t.save}</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>{t.cancel}</Button>
              </form>
            ) : (
              <>
                <span className="flex-1 font-semibold">{cat.label}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing({ id: cat.id, label: cat.label })}>{t.rename}</Button>
              </>
            )}
            <OrderButtons label={cat.label} index={i} count={categories.length} busy={busy} onMove={(to) => reorder(i, to)} />
          </li>
        ))}
      </ol>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => adminSaveInterestCategory(getSupabase(), null, adding))) setAdding("");
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-cat">{t.categoryName}</Label>
          <Input id="new-cat" value={adding} maxLength={INTEREST_LABEL_MAX} onChange={(e) => setAdding(e.target.value)} className="w-56" />
        </div>
        <Button type="submit" variant="outline" disabled={busy || !adding.trim()}>{t.addCategory}</Button>
      </form>
    </section>
  );
}

// ---- Add a tag -------------------------------------------------------------------------------------------------------
function AddTag({ categories, busy, run }: { categories: AdminInterestCategory[]; busy: boolean; run: Run }) {
  const [label, setLabel] = useState("");
  const [emoji, setEmoji] = useState("");
  const [cat, setCat] = useState<string>("");
  return (
    <section aria-labelledby="add-title" className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft">
      <h2 id="add-title" className="font-display text-xl font-semibold">{t.addTag}</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => adminSaveInterestTag(getSupabase(), null, label, emoji || null, Number(cat)))) {
            setLabel("");
            setEmoji("");
          }
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-emoji">{t.emoji}</Label>
          <Input id="new-emoji" value={emoji} maxLength={8} onChange={(e) => setEmoji(e.target.value)} className="w-20 text-center text-lg" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-label">{t.label}</Label>
          <Input id="new-label" value={label} maxLength={INTEREST_LABEL_MAX} onChange={(e) => setLabel(e.target.value)} className="w-56" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="new-cat-pick">{t.category}</Label>
          <Select id="new-cat-pick" value={cat} onChange={(e) => setCat(e.target.value)} className="w-48">
            <option value="">{t.chooseCategory}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </Select>
        </div>
        <Button type="submit" disabled={busy || !label.trim() || !cat}>{t.addTag}</Button>
      </form>
    </section>
  );
}

// ---- One category's tags ---------------------------------------------------------------------------------------------
function CategoryTags({
  category,
  categories,
  tags,
  allTags,
  busy,
  run,
}: {
  category: AdminInterestCategory;
  categories: AdminInterestCategory[];
  tags: AdminInterestTag[];
  allTags: AdminInterestTag[];
  busy: boolean;
  run: Run;
}) {
  const reorder = (from: number, to: number) => {
    const ids = moveItem(tags, from, to).map((x) => x.id);
    run(() => adminReorderInterestTags(getSupabase(), category.id, ids));
  };
  const drag = useDragOrder(reorder);
  const titleId = `tags-${category.id}`;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={titleId} className="font-display text-xl font-semibold">{category.label}</h2>
        <span className="text-sm text-muted">{t.count(tags.length)}</span>
      </div>
      {tags.length === 0 ? (
        <Intro>{t.noTags}</Intro>
      ) : (
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className="w-8 py-2"><span className="sr-only">{t.order}</span></th>
                <th scope="col" className="py-2">{t.emoji}</th>
                <th scope="col" className="py-2">{t.label}</th>
                <th scope="col" className="py-2">{t.category}</th>
                <th scope="col" className="py-2 text-right">{t.users}</th>
                <th scope="col" className="py-2">{t.status}</th>
                <th scope="col" className="py-2">{t.order}</th>
                <th scope="col" className="py-2">{t.actions}</th>
              </tr>
            </thead>
            <tbody>
              {tags.map((tag, i) => (
                <TagRow
                  key={tag.id}
                  tag={tag}
                  index={i}
                  count={tags.length}
                  categories={categories}
                  mergeTargets={allTags.filter((x) => x.id !== tag.id && x.status === "active")}
                  busy={busy}
                  run={run}
                  onMove={(to) => reorder(i, to)}
                  dragProps={drag.rowProps(i)}
                  dragState={drag.dragging === i ? "dragging" : drag.over === i ? "over" : null}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TagRow({
  tag,
  index,
  count,
  categories,
  mergeTargets,
  busy,
  run,
  onMove,
  dragProps,
  dragState,
}: {
  tag: AdminInterestTag;
  index: number;
  count: number;
  categories: AdminInterestCategory[];
  mergeTargets: AdminInterestTag[];
  busy: boolean;
  run: Run;
  onMove: (to: number) => void;
  dragProps: ReturnType<ReturnType<typeof useDragOrder>["rowProps"]>;
  dragState: "dragging" | "over" | null;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "merge">("view");
  const [label, setLabel] = useState(tag.label);
  const [emoji, setEmoji] = useState(tag.emoji ?? "");
  const [cat, setCat] = useState(String(tag.category_id ?? ""));
  const [into, setInto] = useState("");
  const archived = tag.status === "archived";
  const catLabel = categories.find((c) => c.id === tag.category_id)?.label ?? "–";

  return (
    <tr {...dragProps} className={cn("border-t border-line align-middle", archived && "text-muted", dragState === "over" && "outline-2 outline-primary", dragState === "dragging" && "opacity-50")}>
      <td className="py-2">
        <GripVertical aria-hidden className="size-4 cursor-grab text-muted" />
      </td>
      {mode === "edit" ? (
        <td colSpan={7} className="py-2">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => adminSaveInterestTag(getSupabase(), tag.id, label, emoji || null, Number(cat)))) setMode("view");
            }}
          >
            <Input aria-label={t.emoji} value={emoji} maxLength={8} onChange={(e) => setEmoji(e.target.value)} className="h-9 w-16 text-center" />
            <Input aria-label={t.label} value={label} maxLength={INTEREST_LABEL_MAX} onChange={(e) => setLabel(e.target.value)} className="h-9 w-48" autoFocus />
            <Select aria-label={t.category} value={cat} onChange={(e) => setCat(e.target.value)} className="h-9 w-44">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </Select>
            <Button type="submit" size="sm" disabled={busy || !label.trim()}>{t.save}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("view")}>{t.cancel}</Button>
          </form>
        </td>
      ) : mode === "merge" ? (
        <td colSpan={7} className="py-2">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const target = mergeTargets.find((x) => x.id === Number(into));
              if (!target || !window.confirm(t.mergeConfirm(tag.label, target.label, tag.users))) return;
              const done = await run(
                () => adminMergeInterestTags(getSupabase(), tag.id, target.id),
                (r) => {
                  const m = r as { moved: number; already_had_both: number };
                  return t.merged(m.moved, m.already_had_both);
                },
              );
              if (done) setMode("view");
            }}
          >
            <Label htmlFor={`merge-${tag.id}`} className="self-center normal-case">{t.mergeInto(tag.label)}</Label>
            <Select id={`merge-${tag.id}`} value={into} onChange={(e) => setInto(e.target.value)} className="h-9 w-52">
              <option value="">{t.mergeChoose}</option>
              {mergeTargets.map((x) => (
                <option key={x.id} value={x.id}>{x.emoji ? `${x.emoji} ` : ""}{x.label}</option>
              ))}
            </Select>
            <Button type="submit" size="sm" variant="coral" disabled={busy || !into}>{t.merge}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("view")}>{t.cancel}</Button>
          </form>
        </td>
      ) : (
        <>
          <td className="py-2 text-lg">{tag.emoji ?? ""}</td>
          <td className="py-2 font-semibold">{tag.label}</td>
          <td className="py-2">{catLabel}</td>
          <td className="py-2 text-right tabular-nums">{tag.users}</td>
          <td className="py-2">
            <Badge variant={archived ? "outline" : "verified"}>{archived ? t.archived : t.active}</Badge>
          </td>
          <td className="py-2">
            <OrderButtons label={tag.label} index={index} count={count} busy={busy} onMove={onMove} />
          </td>
          <td className="py-2">
            <span className="flex flex-wrap gap-1">
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setMode("edit")}>{t.edit}</Button>
              {archived ? (
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(() => adminSetInterestTagStatus(getSupabase(), tag.id, "active"))}>
                  {t.restore}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => window.confirm(t.archiveConfirm(tag.label, tag.users)) && run(() => adminSetInterestTagStatus(getSupabase(), tag.id, "archived"))}
                >
                  {t.archive}
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" disabled={busy || mergeTargets.length === 0} onClick={() => setMode("merge")}>
                {t.merge}
              </Button>
              {tag.users === 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => window.confirm(t.deleteConfirm(tag.label)) && run(() => adminDeleteInterestTag(getSupabase(), tag.id))}
                >
                  {t.delete}
                </Button>
              )}
            </span>
          </td>
        </>
      )}
    </tr>
  );
}
