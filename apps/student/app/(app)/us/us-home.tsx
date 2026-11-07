"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Gamepad2, Image as ImageIcon, LayoutGrid, MapPin, NotebookPen, Pencil, Sparkles } from "lucide-react";
import {
  copy,
  dateBadge,
  formatCoupleDate,
  formatCoupleTime,
  getMatchGames,
  isOpen,
  monthsLabel,
  untilLabel,
  type GameType,
} from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { PhotoCircle } from "@/components/games/avatar";
import { useCoupleHome } from "@/components/couples/use-couple-home";
import { useToast } from "@/components/toast";
import { Button, ErrorNote, Spinner, buttonClass, cx } from "@/components/ui";
import dynamic from "next/dynamic";

// Loaded the first time it's opened, so it isn't part of this page's first download.
const PlaySheet = dynamic(() => import("@/components/games/play-sheet").then((m) => m.PlaySheet), { ssr: false });
const AddMemorySheet = dynamic(() => import("@/components/couples/add-memory-sheet").then((m) => m.AddMemorySheet), { ssr: false });
const NoteSheet = dynamic(() => import("@/components/couples/note-sheet").then((m) => m.NoteSheet), { ssr: false });
const PlanDateSheet = dynamic(() => import("@/components/couples/plan-date-sheet").then((m) => m.PlanDateSheet), { ssr: false });

const c = copy.couples.home;

type Sheet = "note" | "memory" | "game" | "date" | null;

/** 10b: the Us home. Soft coral background, the two of you, a milestone when there's one, the next date, four quick actions. */
export function UsHome() {
  const router = useRouter();
  const { home, status, me, reload, retry } = useCoupleHome();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [openGames, setOpenGames] = useState<GameType[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const { show, region } = useToast();

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const background = <div aria-hidden className="fixed inset-0 -z-10 bg-coral-tint dark:bg-indigo-deep" />;

  if (status === "loading") return <>{background}<Spinner label={c.loading} /></>;
  if (status === "error") {
    return (
      <>
        {background}
        <div className="flex flex-col gap-4 pt-6">
          <ErrorNote>{copy.couples.loadFailed}</ErrorNote>
          <Button onClick={retry}>{copy.couples.retry}</Button>
        </div>
      </>
    );
  }
  if (status === "none" || !home || !me) {
    // Not in a couple (for example it just ended): nothing to show here.
    return (
      <>
        {background}
        <div className="flex flex-col items-start gap-4 pt-6">
          <p className="text-muted">{copy.couples.card.ended}</p>
          <Link href="/today" className={buttonClass("trust")}>
            {c.backToToday}
          </Link>
        </div>
      </>
    );
  }

  const { couple, other, next_date: next, current_milestone: milestone } = home;
  const mePhoto = home.me.photos[0];

  async function openGame() {
    try {
      const games = await getMatchGames(getSupabase(), couple.match_id);
      setOpenGames(games.filter(isOpen).map((g) => g.game_type));
    } catch {
      setOpenGames([]);
    }
    setSheet("game");
  }

  const actions = [
    { key: "note", label: c.actions.note, icon: Pencil, tone: "bg-sunny", onClick: () => setSheet("note") },
    { key: "memory", label: c.actions.memory, icon: ImageIcon, tone: "bg-mint-tint", onClick: () => setSheet("memory") },
    { key: "game", label: c.actions.game, icon: Gamepad2, tone: "bg-lilac", onClick: openGame },
    { key: "date", label: c.actions.date, icon: MapPin, tone: "bg-white", onClick: () => setSheet("date") },
  ];

  const until = next ? untilLabel(next.starts_at, now) : null;
  const badge = next ? dateBadge(next.starts_at) : null;

  return (
    <>
      {background}
      <div className="flex flex-col gap-4">
        <header className="flex items-center gap-3">
          <div className="flex shrink-0 items-center" aria-hidden>
            <PhotoCircle photo={mePhoto} className="size-14 ring-2 ring-coral-tint dark:ring-indigo-deep" />
            <PhotoCircle photo={other.photos[0]} className="-ml-4 size-14 ring-2 ring-coral-tint dark:ring-indigo-deep" />
          </div>
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate font-display text-2xl leading-tight font-bold text-indigo dark:text-ink">
              {c.couple(home.me.first_name, other.first_name)}
            </h1>
            {couple.started_at && <p className="text-xs text-muted">{c.together(formatCoupleDate(couple.started_at))}</p>}
          </div>
        </header>

        {milestone && (
          <section aria-label={c.milestone(monthsLabel(milestone.months))} className="flex items-center gap-3 rounded-3xl bg-indigo p-4 text-cream shadow-soft">
            <Sparkles aria-hidden className="size-7 shrink-0 text-sunny" />
            <div className="flex flex-col">
              <h2 className="font-display text-lg leading-tight font-bold">{c.milestone(monthsLabel(milestone.months))}</h2>
              <p className="text-sm text-cream/85">{c.since(formatCoupleDate(couple.matched_at))}</p>
            </div>
          </section>
        )}

        <section aria-labelledby="next-date" className="flex flex-col gap-2 rounded-3xl bg-card p-4 shadow-soft">
          <h2 id="next-date" className="text-[11px] font-bold tracking-wider text-muted uppercase">
            {c.nextDate}
          </h2>
          {next && badge ? (
            <div className="flex items-center gap-3">
              <div className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-sunny-tint py-1 text-ink-fixed" aria-hidden>
                <span className="text-[10px] leading-none font-bold">{badge.day}</span>
                <span className="font-display text-xl leading-tight font-bold">{badge.date}</span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-bold">{next.title}</span>
                <span className="flex items-center gap-1 truncate text-xs text-muted">
                  <MapPin aria-hidden className="size-3 shrink-0" />
                  {[next.place, formatCoupleTime(next.starts_at)].filter(Boolean).join(" · ")}
                </span>
              </div>
              {until && <span className="shrink-0 rounded-full bg-coral-tint px-3 py-1 text-xs font-bold text-ink-fixed">{until}</span>}
            </div>
          ) : (
            <p className="text-sm text-muted">{c.noDate}</p>
          )}
        </section>

        <ul className="grid grid-cols-2 gap-3">
          {actions.map(({ key, label, icon: Icon, tone, onClick }) => (
            <li key={key}>
              <button
                type="button"
                onClick={onClick}
                className={cx("flex min-h-28 w-full flex-col items-start justify-between rounded-3xl p-4 text-left font-display text-lg font-semibold text-ink-fixed shadow-soft active:scale-[0.98]", tone)}
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-white">
                  <Icon aria-hidden className="size-5" />
                </span>
                {label}
              </button>
            </li>
          ))}
        </ul>

        <ul className="flex flex-col overflow-hidden rounded-3xl bg-card shadow-soft">
          <NavRow href="/us/memories" icon={<LayoutGrid aria-hidden className="size-5" />} label={c.memories} />
          <NavRow href="/us/notes" icon={<NotebookPen aria-hidden className="size-5" />} label={c.notes} />
        </ul>
      </div>

      {sheet === "note" && <NoteSheet coupleId={couple.id} meId={me} onClose={() => setSheet(null)} onSaved={() => { reload(); show(copy.couples.note.saved); }} />}
      {sheet === "memory" && <AddMemorySheet coupleId={couple.id} meId={me} onClose={() => setSheet(null)} onSaved={() => show(copy.couples.memories.saved)} />}
      {sheet === "date" && <PlanDateSheet coupleId={couple.id} meId={me} onClose={() => setSheet(null)} onSaved={() => { reload(); show(copy.couples.date.saved); }} />}
      {sheet === "game" && (
        <PlaySheet
          matchId={couple.match_id}
          name={other.first_name}
          openTypes={openGames}
          onClose={() => setSheet(null)}
          onInvited={() => router.push(`/matches/${couple.match_id}`)}
        />
      )}
      {region}
    </>
  );
}

function NavRow({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={href} className="flex min-h-14 items-center gap-3 px-4">
        <span className="flex size-9 items-center justify-center rounded-xl bg-lilac text-indigo">{icon}</span>
        <span className="flex-1 font-bold">{label}</span>
        <ChevronRight aria-hidden className="size-5 text-muted" />
      </Link>
    </li>
  );
}

