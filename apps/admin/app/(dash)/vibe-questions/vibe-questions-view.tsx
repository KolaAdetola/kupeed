"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  RpcError,
  adminCopy,
  adminReorderVibe,
  adminSaveVibeOption,
  adminSaveVibeQuestion,
  adminSetVibeStatus,
  adminVibeQuestions,
  moveItem,
  type AdminVibeQuestion,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { useStaff } from "@/components/staff-gate";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Intro, Message } from "../settings/section-ui";
import { cn } from "@/lib/utils";

const v = adminCopy.vibe;
const t = adminCopy.interestTags; // shared words: Save, Cancel, Edit, Archive, Restore, Move up/down

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

export function VibeQuestionsView() {
  const staff = useStaff();
  const [items, setItems] = useState<AdminVibeQuestion[] | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(await adminVibeQuestions(getSupabase()));
    } catch {
      setError(v.loadFailed);
    }
  }, []);

  useEffect(() => {
    if (staff.role !== "admin") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    load();
  }, [load, staff.role]);

  const run: Run = useCallback(
    async (action) => {
      setBusy(true);
      setOk(null);
      setError(null);
      try {
        await action();
        setOk(v.saved);
        await load();
        return true;
      } catch (e) {
        setError(e instanceof RpcError && e.hint === "length" ? v.tooLong : v.failed);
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
        <PageHeader title={v.title} />
        <Intro>{v.adminsOnly}</Intro>
      </>
    );
  }

  return (
    <>
      <PageHeader title={v.title} subtitle={v.subtitle} />
      <div className="flex flex-col gap-5">
        <Message ok={ok} error={error} />
        <Intro>{v.intentNote}</Intro>
        {!items ? (
          error ? null : <p className="text-muted">Loading…</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {items.map((q, i) => (
              <QuestionCard
                key={q.id}
                q={q}
                index={i}
                count={items.length}
                busy={busy}
                run={run}
                onMove={(to) => run(() => adminReorderVibe(getSupabase(), null, moveItem(items, i, to).map((x) => x.id)))}
              />
            ))}
          </ol>
        )}
        <form
          className="flex flex-wrap items-end gap-2 rounded-2xl bg-card p-5 shadow-soft"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => adminSaveVibeQuestion(getSupabase(), null, adding))) setAdding("");
          }}
        >
          <div className="flex flex-1 flex-col gap-1">
            <Label htmlFor="new-q">{v.addQuestion}</Label>
            <Input id="new-q" value={adding} maxLength={80} onChange={(e) => setAdding(e.target.value)} />
          </div>
          <Button type="submit" disabled={busy || adding.trim().length < 3}>{v.addQuestion}</Button>
        </form>
      </div>
    </>
  );
}

function Arrows({ label, index, count, busy, onMove }: { label: string; index: number; count: number; busy: boolean; onMove: (to: number) => void }) {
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

function QuestionCard({ q, index, count, busy, run, onMove }: { q: AdminVibeQuestion; index: number; count: number; busy: boolean; run: Run; onMove: (to: number) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [newOption, setNewOption] = useState("");
  const archived = q.status === "archived";
  const titleId = `q-${q.id}`;

  return (
    <li aria-labelledby={titleId} className={cn("flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft", archived && "opacity-70")}>
      <div className="flex flex-wrap items-start gap-2">
        {editing !== null ? (
          <form
            className="flex flex-1 flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => adminSaveVibeQuestion(getSupabase(), q.id, editing))) setEditing(null);
            }}
          >
            <Input aria-label={v.question} value={editing} maxLength={80} onChange={(e) => setEditing(e.target.value)} className="h-9 flex-1" autoFocus />
            <Button type="submit" size="sm" disabled={busy}>{t.save}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>{t.cancel}</Button>
          </form>
        ) : (
          <div className="flex flex-1 flex-col gap-1">
            <h2 id={titleId} className="font-display text-lg font-semibold">{q.prompt}</h2>
            <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <Badge variant={archived ? "outline" : "verified"}>{archived ? t.archived : t.active}</Badge>
              {v.answered(q.answered)}
            </span>
          </div>
        )}
        <span className="flex flex-wrap items-center gap-1">
          {editing === null && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(q.prompt)}>{t.edit}</Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => run(() => adminSetVibeStatus(getSupabase(), "question", q.id, archived ? "active" : "archived"))}
          >
            {archived ? t.restore : t.archive}
          </Button>
          <Arrows label={q.prompt} index={index} count={count} busy={busy} onMove={onMove} />
        </span>
      </div>
      {archived && <Intro>{v.archivedNote}</Intro>}

      <ul className="flex flex-col gap-1.5">
        {q.options.map((o, i) => (
          <OptionRow
            key={o.id}
            option={o}
            index={i}
            count={q.options.length}
            busy={busy}
            run={run}
            onMove={(to) => run(() => adminReorderVibe(getSupabase(), q.id, moveItem(q.options, i, to).map((x) => x.id)))}
          />
        ))}
      </ul>

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => adminSaveVibeOption(getSupabase(), null, q.id, newOption))) setNewOption("");
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor={`opt-${q.id}`}>{v.answer}</Label>
          <Input id={`opt-${q.id}`} value={newOption} maxLength={48} onChange={(e) => setNewOption(e.target.value)} className="h-9 w-64" />
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={busy || !newOption.trim()}>{v.addAnswer}</Button>
      </form>
    </li>
  );
}

function OptionRow({
  option,
  index,
  count,
  busy,
  run,
  onMove,
}: {
  option: AdminVibeQuestion["options"][number];
  index: number;
  count: number;
  busy: boolean;
  run: Run;
  onMove: (to: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const archived = option.status === "archived";
  return (
    <li className={cn("flex flex-wrap items-center gap-2 rounded-xl bg-sunk px-3 py-1.5", archived && "text-muted")}>
      {editing !== null ? (
        <form
          className="flex flex-1 flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => adminSaveVibeOption(getSupabase(), option.id, 0, editing))) setEditing(null);
          }}
        >
          <Input aria-label={v.answer} value={editing} maxLength={48} onChange={(e) => setEditing(e.target.value)} className="h-9 flex-1" autoFocus />
          <Button type="submit" size="sm" disabled={busy}>{t.save}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>{t.cancel}</Button>
        </form>
      ) : (
        <>
          <span className="flex-1 font-semibold">{option.label}</span>
          {archived && <Badge variant="outline">{t.archived}</Badge>}
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(option.label)}>{t.edit}</Button>
        </>
      )}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={() => run(() => adminSetVibeStatus(getSupabase(), "option", option.id, archived ? "active" : "archived"))}
      >
        {archived ? t.restore : t.archive}
      </Button>
      <Arrows label={option.label} index={index} count={count} busy={busy} onMove={onMove} />
    </li>
  );
}
