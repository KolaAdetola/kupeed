"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Ban, ChevronRight, EyeOff, Flag, Lightbulb, Phone, ShieldCheck } from "lucide-react";
import { copy, getBlockedUsers, getCampusInfo, getMyHidden, getMyReports } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { SafetyHeader } from "./safety-ui";

const c = copy.safetyCentre;

type Counts = { reviewing: number | null; blocked: number | null; hidden: number | null };

/**
 * Me → Safety centre. Rows for what a student can look at and undo, a plain "in danger right now" card with a
 * tap-to-call button, and a pointer to where blocking and reporting live. Calm: no motion, jokes or emoji.
 */
export function SafetyCentre() {
  const [counts, setCounts] = useState<Counts>({ reviewing: null, blocked: null, hidden: null });
  const [phone, setPhone] = useState<string | null | undefined>(undefined); // undefined = still loading

  useEffect(() => {
    const sb = getSupabase();
    // Each number loads on its own: one that can't be reached just shows no count.
    getMyReports(sb).then(
      (r) => setCounts((x) => ({ ...x, reviewing: r.filter((i) => i.status === "open" || i.status === "in_review").length })),
      () => {},
    );
    getBlockedUsers(sb).then((b) => setCounts((x) => ({ ...x, blocked: b.length })), () => {});
    getMyHidden(sb).then((h) => setCounts((x) => ({ ...x, hidden: h.length })), () => {});
    getCampusInfo(sb).then((i) => setPhone(i?.security_phone ?? null), () => setPhone(null));
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <SafetyHeader
        title={c.title}
        back="/me"
        icon={
          <span className="flex size-12 items-center justify-center rounded-2xl bg-indigo text-cream">
            <ShieldCheck aria-hidden className="size-6" />
          </span>
        }
      />
      <p className="-mt-2 text-sm text-muted">{c.subtitle}</p>

      <ul className="overflow-hidden rounded-3xl bg-card shadow-soft">
        <Row
          href="/safety/reports"
          tint="bg-coral-tint"
          icon={<Flag aria-hidden className="size-5" />}
          title={c.rows.reports}
          sub={counts.reviewing ? c.reportsBeingReviewed(counts.reviewing) : undefined}
        />
        <Row href="/safety/blocked" tint="bg-lilac" icon={<Ban aria-hidden className="size-5" />} title={c.rows.blocked} count={counts.blocked} />
        <Row href="/safety/hidden" tint="bg-lilac" icon={<EyeOff aria-hidden className="size-5" />} title={c.rows.hidden} count={counts.hidden} />
        <Row href="/safety/tips" tint="bg-mint-tint" icon={<Lightbulb aria-hidden className="size-5" />} title={c.rows.tips} />
      </ul>

      <section aria-labelledby="danger" className="flex flex-col gap-3 rounded-3xl bg-coral-tint p-4 text-ink-fixed">
        <h2 id="danger" className="flex items-center gap-2 font-bold">
          <Phone aria-hidden className="size-5 text-coral-deep" />
          {c.danger.title}
        </h2>
        <p className="text-sm">{phone === null ? c.danger.noNumber : c.danger.body}</p>
        {phone && (
          <a
            href={`tel:${phone.replace(/[^+\d]/g, "")}`}
            className="font-display flex min-h-14 items-center justify-center rounded-2xl bg-coral-deep px-4 text-center text-lg font-semibold text-white"
          >
            {c.danger.call(phone)}
          </a>
        )}
      </section>

      <p className="text-center text-sm text-muted">{c.footer}</p>
    </div>
  );
}

function Row({ href, tint, icon, title, sub, count }: { href: string; tint: string; icon: ReactNode; title: string; sub?: string; count?: number | null }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <Link href={href} className="flex min-h-16 items-center gap-3 px-4 py-2">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-ink-fixed ${tint}`}>{icon}</span>
        <span className="flex flex-1 flex-col">
          <span className="font-bold">{title}</span>
          {sub && <span className="text-xs text-muted">{sub}</span>}
        </span>
        {count != null && count > 0 && <span className="text-sm font-semibold text-muted">{count}</span>}
        <ChevronRight aria-hidden className="size-5 text-muted" />
      </Link>
    </li>
  );
}
