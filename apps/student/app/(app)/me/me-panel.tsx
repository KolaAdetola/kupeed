"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgeCheck, ChevronRight, LogOut, PauseCircle, Pencil } from "lucide-react";
import { disablePush, type VerificationStatus } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { ErrorNote, Spinner, VerificationPill, cx } from "@/components/ui";
import { NotificationsCard } from "./notifications-card";
import { MarketingCard } from "./marketing-card";
import { StrengthCard } from "./strength-card";

type Me = {
  first_name: string | null;
  verification_status: VerificationStatus;
  is_paused: boolean;
  onboarding_completed_at: string | null;
};

export function MePanel() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setUserId(data.user.id);
      // RLS: a student can only ever read their own profile row.
      const { data: row, error } = await sb
        .from("profiles")
        .select("first_name, verification_status, is_paused, onboarding_completed_at")
        .eq("id", data.user.id)
        .single();
      if (error) setError(error.message);
      else setMe(row as Me);
    });
  }, []);

  async function togglePause() {
    if (!me) return;
    const next = !me.is_paused;
    setMe({ ...me, is_paused: next });
    const { data } = await getSupabase().auth.getUser();
    const { error } = await getSupabase().from("profiles").update({ is_paused: next }).eq("id", data.user!.id);
    if (error) {
      setMe({ ...me, is_paused: !next });
      setError(error.message);
    }
  }

  async function signOut() {
    // Stop sending this phone notifications for the account being left. Best effort: never block signing out.
    if (userId) await disablePush(getSupabase(), userId).catch(() => {});
    await getSupabase().auth.signOut();
    router.replace("/welcome");
    router.refresh();
  }

  if (error && !me) return <ErrorNote>{error}</ErrorNote>;
  if (!me) return <Spinner />;

  const row = "flex min-h-14 items-center gap-3 px-4 border-b border-line last:border-b-0";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{me.first_name ?? "Your profile"}</h1>
        <VerificationPill status={me.verification_status} />
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="overflow-hidden rounded-3xl bg-card shadow-soft">
        <Link href={me.onboarding_completed_at ? "/me/edit" : "/onboarding"} className={row}>
          <Pencil aria-hidden className="size-5 text-indigo dark:text-ink" />
          <span className="flex-1 font-bold">{me.onboarding_completed_at ? "Edit profile" : "Finish your profile"}</span>
          <ChevronRight aria-hidden className="size-5 text-muted" />
        </Link>
        <Link href="/verify" className={row}>
          <BadgeCheck aria-hidden className="size-5 fill-mint text-ink-fixed" />
          <span className="flex-1 font-bold">Verification</span>
          <ChevronRight aria-hidden className="size-5 text-muted" />
        </Link>
        <div className={row}>
          <PauseCircle aria-hidden className="size-5 text-coral-text" />
          <span className="flex flex-1 flex-col">
            <span id="pause-label" className="font-bold">Pause my profile</span>
            <span className="text-xs text-muted">Exam season? We get it.</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={me.is_paused}
            aria-labelledby="pause-label"
            onClick={togglePause}
            className={cx("relative h-8 w-13 shrink-0 rounded-full transition-colors", me.is_paused ? "bg-mint" : "bg-outline")}
          >
            <span className={cx("absolute top-1 size-6 rounded-full bg-white transition-all", me.is_paused ? "left-6" : "left-1")} />
          </button>
        </div>
      </div>

      {me.onboarding_completed_at && <StrengthCard />}

      {userId && <NotificationsCard userId={userId} />}
      {userId && <MarketingCard userId={userId} />}

      <button type="button" onClick={signOut} className="flex min-h-12 items-center justify-center gap-2 font-bold text-coral-text">
        <LogOut aria-hidden className="size-5" /> Log out
      </button>
    </div>
  );
}
