"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, AtSign, BadgeCheck, ChevronRight, LogOut, PauseCircle, Trash2 } from "lucide-react";
import { LEGAL_PATHS, REQUIRED_DOCUMENTS, copy, disablePush, friendlyError, loadMyHandle, setFindableByHandle } from "@campus/shared";
import { getSupabase } from "@/lib/supabase/client";
import { DeleteAccountSheet } from "@/components/delete-account-sheet";
import { ErrorNote, Spinner, cx } from "@/components/ui";
import { MarketingCard } from "@/app/(app)/me/marketing-card";
import { NotificationsCard } from "@/app/(app)/me/notifications-card";

const row = "flex min-h-14 items-center gap-3 px-4 border-b border-line last:border-b-0";

/** Everything that used to sit on the Me tab: verification, pause, notifications, news, legal and log out. */
export function SettingsPanel() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [paused, setPaused] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [findable, setFindable] = useState<boolean | null>(null);

  useEffect(() => {
    const sb = getSupabase();
    sb.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setUserId(data.user.id);
      const { data: p, error } = await sb.from("profiles").select("is_paused").eq("id", data.user.id).single();
      if (error) setError(friendlyError(error));
      else setPaused(Boolean(p.is_paused));
      loadMyHandle(sb, data.user.id).then((h) => setFindable(h.findable), () => {});
    });
  }, []);

  async function togglePause() {
    if (paused === null || !userId) return;
    const next = !paused;
    setPaused(next);
    const { error } = await getSupabase().from("profiles").update({ is_paused: next }).eq("id", userId);
    if (error) {
      setPaused(!next);
      setError(friendlyError(error));
    }
  }

  async function toggleFindable() {
    if (findable === null || !userId) return;
    const next = !findable;
    setFindable(next);
    try {
      await setFindableByHandle(getSupabase(), userId, next);
    } catch (e) {
      setFindable(!next);
      setError(friendlyError(e));
    }
  }

  async function signOut() {
    // Stop sending this phone notifications for the account being left. Best effort: never block signing out.
    if (userId) await disablePush(getSupabase(), userId).catch(() => {});
    await getSupabase().auth.signOut();
    router.replace("/welcome");
    router.refresh();
  }

  if (!userId || paused === null) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <Link
          href="/me"
          aria-label={copy.profileView.back}
          className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{copy.profileView.settings.title}</h1>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="overflow-hidden rounded-3xl bg-card shadow-soft">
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
            aria-checked={paused}
            aria-labelledby="pause-label"
            onClick={togglePause}
            className={cx("relative h-8 w-13 shrink-0 rounded-full transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']", paused ? "bg-mint" : "bg-outline")}
          >
            <span className={cx("absolute top-1 size-6 rounded-full bg-white transition-all", paused ? "left-6" : "left-1")} />
          </button>
        </div>
        {findable !== null && (
          <div className={row}>
            <AtSign aria-hidden className="size-5 text-indigo dark:text-ink" />
            <span className="flex flex-1 flex-col">
              <span id="findable-label" className="font-bold">{copy.handle.findable.title}</span>
              <span className="text-xs text-muted">{copy.handle.findable.hint}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={findable}
              aria-labelledby="findable-label"
              onClick={toggleFindable}
              className={cx("relative h-8 w-13 shrink-0 rounded-full transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-['']", findable ? "bg-mint" : "bg-outline")}
            >
              <span className={cx("absolute top-1 size-6 rounded-full bg-white transition-all", findable ? "left-6" : "left-1")} />
            </button>
          </div>
        )}
      </div>

      <NotificationsCard userId={userId} />
      <MarketingCard userId={userId} />

      <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
        {REQUIRED_DOCUMENTS.map((d) => (
          <Link key={d} href={LEGAL_PATHS[d]} className="font-bold text-coral-text underline underline-offset-4">
            {copy.legal.docs[d].short}
          </Link>
        ))}
      </nav>

      <button type="button" onClick={signOut} className="flex min-h-12 items-center justify-center gap-2 font-bold text-coral-text">
        <LogOut aria-hidden className="size-5" /> Log out
      </button>

      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setDeleting(true)}
        className="flex min-h-14 items-center gap-3 rounded-3xl bg-card px-4 text-left shadow-soft"
      >
        <Trash2 aria-hidden className="size-5 text-muted" />
        <span className="flex flex-1 flex-col">
          <span className="font-bold">{copy.deleteAccount.row}</span>
          <span className="text-xs text-muted">{copy.deleteAccount.hint}</span>
        </span>
        <ChevronRight aria-hidden className="size-5 text-muted" />
      </button>
      {deleting && <DeleteAccountSheet userId={userId} onClose={() => setDeleting(false)} />}
    </div>
  );
}
