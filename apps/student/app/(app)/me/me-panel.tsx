"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, ChevronRight, Image as ImageIcon, Lock, LogOut, Settings, ShieldCheck, Sparkles } from "lucide-react";
import { copy, disablePush, friendlyError, getProfileCard, type Banner, type ProfileCard, type VerificationStatus } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { shareInvite } from "@/lib/share-invite";
import { BottomSheet } from "@/components/bottom-sheet";
import { useToast } from "@/components/toast";
import { InstallRow } from "@/components/install/install-row";
import { ProfileView } from "@/components/profile-view/profile-view";
import { ErrorNote, Spinner, VerificationPill } from "@/components/ui";
import { HandleCard } from "@/components/handle/handle-card";
import { StrengthCard } from "./strength-card";
import dynamic from "next/dynamic";

// Loaded the first time it's opened, so it isn't part of this page's first download.
const BannerPicker = dynamic(() => import("@/components/profile-view/banner-picker").then((m) => m.BannerPicker), { ssr: false });
const PreviewSheet = dynamic(() => import("@/app/(flow)/me/edit/preview-sheet").then((m) => m.PreviewSheet), { ssr: false });

const c = copy.profileView;

type Me = {
  first_name: string | null;
  verification_status: VerificationStatus;
  onboarding_completed_at: string | null;
};

const row = "flex min-h-14 items-center gap-3 px-4 border-b border-line last:border-b-0";

/** The Me tab: your own profile, shown the way a match sees it, plus a few things only you see. */
export function MePanel() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [card, setCard] = useState<ProfileCard | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"preview" | "more" | "banner" | null>(null);
  const { show, region } = useToast();

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setUserId(data.user.id);
      // RLS: a student can only ever read their own profile row.
      const { data: row, error } = await sb
        .from("profiles")
        .select("first_name, verification_status, onboarding_completed_at")
        .eq("id", data.user.id)
        .single();
      if (error) return setError(friendlyError(error));
      setMe(row as Me);
      if ((row as Me).onboarding_completed_at) {
        // The same card other students get, so this is exactly what they see.
        getProfileCard(sb, data.user.id).then(setCard, () => setError(c.loadFailed));
      }
    });
  }, []);

  async function signOut() {
    // Stop sending this phone notifications for the account being left. Best effort: never block signing out.
    if (userId) await disablePush(getSupabase(), userId).catch(() => {});
    await getSupabase().auth.signOut();
    router.replace("/welcome");
    router.refresh();
  }

  async function share() {
    if (!card) return;
    try {
      // The banner currently on screen (null when it's a photo, which is never shared).
      const art = document.querySelector<SVGSVGElement>("[data-banner-art] > svg");
      const result = await shareInvite(card.first_name, art);
      if (result === "saved") show(c.invite.saved);
    } catch {
      show(c.invite.failed);
    }
  }

  if (error && !me) return <ErrorNote>{error}</ErrorNote>;
  if (!me) return <Spinner />;

  // Setup isn't finished: there's no profile to show yet.
  if (!me.onboarding_completed_at) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{me.first_name ?? "Your profile"}</h1>
          <VerificationPill status={me.verification_status} />
        </div>
        <div className="overflow-hidden rounded-3xl bg-card shadow-soft">
          <Link href="/onboarding" className={row}>
            <span className="flex-1 font-bold">Finish your profile</span>
            <ChevronRight aria-hidden className="size-5 text-muted" />
          </Link>
          <Link href="/safety" className={row}>
            <ShieldCheck aria-hidden className="size-5 text-indigo dark:text-ink" />
            <span className="flex-1 font-bold">{c.safetyCentre.title}</span>
            <ChevronRight aria-hidden className="size-5 text-muted" />
          </Link>
          <Link href="/me/settings" className={row}>
            <Settings aria-hidden className="size-5 text-indigo dark:text-ink" />
            <span className="flex-1 font-bold">{c.settings.title}</span>
            <ChevronRight aria-hidden className="size-5 text-muted" />
          </Link>
        </div>
      </div>
    );
  }

  if (!card) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  const setBanner = (banner: Banner) => setCard((cur) => (cur ? { ...cur, banner } : cur));

  return (
    <>
      <ProfileView
        card={card}
        mode={{ kind: "own", onPreview: () => setSheet("preview"), onShare: share, onMore: () => setSheet("more") }}
        above={
          <div className="flex flex-col gap-3">
            {userId && <HandleCard userId={userId} firstName={card.first_name} />}
            <StrengthCard />
          </div>
        }
        below={
          <div className="flex flex-col gap-3">
            <div className="overflow-hidden rounded-3xl bg-card shadow-soft">
              <Link href="/me/vibe" className={row}>
                <Sparkles aria-hidden className="size-5 text-indigo dark:text-ink" />
                <span className="flex flex-1 flex-col">
                  <span className="font-bold">{copy.vibe.row}</span>
                  <span className="text-xs text-muted">{copy.vibe.rowHint}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 text-muted" />
              </Link>
              <Link href="/me/edit?section=privacy" className={row}>
                <Lock aria-hidden className="size-5 text-indigo dark:text-ink" />
                <span className="flex flex-1 flex-col">
                  <span className="font-bold">{c.privacy.title}</span>
                  <span className="text-xs text-muted">{c.privacy.hint}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 text-muted" />
              </Link>
              <InstallRow className={row} />
              <Link href="/me/notices" className={row}>
                <Bell aria-hidden className="size-5 text-indigo dark:text-ink" />
                <span className="flex flex-1 flex-col">
                  <span className="font-bold">{copy.notices.row}</span>
                  <span className="text-xs text-muted">{copy.notices.rowHint}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 text-muted" />
              </Link>
              <Link href="/safety" className={row}>
                <ShieldCheck aria-hidden className="size-5 text-indigo dark:text-ink" />
                <span className="flex flex-1 flex-col">
                  <span className="font-bold">{c.safetyCentre.title}</span>
                  <span className="text-xs text-muted">{c.safetyCentre.hint}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 text-muted" />
              </Link>
              <Link href="/me/settings" className={row}>
                <Settings aria-hidden className="size-5 text-indigo dark:text-ink" />
                <span className="flex flex-1 flex-col">
                  <span className="font-bold">{c.settings.title}</span>
                  <span className="text-xs text-muted">{c.settings.hint}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 text-muted" />
              </Link>
            </div>
            <p className="text-center text-xs text-muted">{c.invite.note}</p>
          </div>
        }
      />

      {sheet === "preview" && userId && <PreviewSheet userId={userId} onClose={() => setSheet(null)} />}

      {sheet === "more" && (
        <BottomSheet title={c.more} onClose={() => setSheet(null)}>
          <div className="overflow-hidden rounded-3xl bg-card shadow-soft">
            <button type="button" onClick={() => setSheet("banner")} className={`${row} w-full text-left`}>
              <ImageIcon aria-hidden className="size-5 text-indigo dark:text-ink" />
              <span className="flex-1 font-bold">{c.menu.banner}</span>
            </button>
            <Link href="/me/settings" className={row}>
              <Settings aria-hidden className="size-5 text-indigo dark:text-ink" />
              <span className="flex-1 font-bold">{c.menu.settings}</span>
            </Link>
            <button type="button" onClick={signOut} className={`${row} w-full text-left`}>
              <LogOut aria-hidden className="size-5 text-coral-text" />
              <span className="flex-1 font-bold text-coral-text">{c.menu.logOut}</span>
            </button>
          </div>
        </BottomSheet>
      )}

      {sheet === "banner" && userId && (
        <BannerPicker
          userId={userId}
          current={card.banner}
          onClose={() => setSheet(null)}
          onSaved={(b) => {
            setBanner(b);
            setSheet(null);
            show(c.banner.saved);
          }}
        />
      )}

      {region}
    </>
  );
}
