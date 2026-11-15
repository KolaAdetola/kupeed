import { BookOpen, Building2, Coffee, MapPin, Sun, TreeDeciduous, Users, Utensils, type LucideIcon } from "lucide-react";
import { RpcError, copy, createPlanShare, planShareUrl, type SpotIcon } from "@campus/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appOrigin } from "@/lib/features";

const ICONS: Record<SpotIcon, LucideIcon> = {
  "map-pin": MapPin,
  coffee: Coffee,
  "book-open": BookOpen,
  utensils: Utensils,
  trees: TreeDeciduous,
  building: Building2,
  sun: Sun,
  users: Users,
};

/** The icon staff picked for a spot (a pin if it's something we don't know). */
export function SpotGlyph({ icon, className }: { icon: string; className?: string }) {
  const Icon = ICONS[icon as SpotIcon] ?? MapPin;
  return <Icon aria-hidden className={className} />;
}

/** Calm wording for whatever the database refused with. */
export function meetupError(e: unknown): string {
  const errors = copy.meetup.errors;
  if (e instanceof RpcError) {
    if (e.code === "P0002") return errors.ended;
    const hint = e.hint as keyof typeof errors | undefined;
    if (hint && hint in errors) return errors[hint];
  }
  return errors.failed;
}

/**
 * Makes the share link and hands it to the phone's share sheet (WhatsApp and so on). Where the browser
 * can't share, or the share sheet isn't available, the link is copied instead.
 * Returns "shared", "copied" or "cancelled" (the student closed the share sheet). Throws if the link
 * couldn't be made, or neither sharing nor copying worked.
 */
export async function sharePlanWithFriend(
  sb: SupabaseClient,
  plan: { id: string },
  text: string,
): Promise<"shared" | "copied" | "cancelled"> {
  const token = await createPlanShare(sb, plan.id);
  const url = planShareUrl(appOrigin(), token);
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: copy.meetup.shareTitle, text, url });
      return "shared";
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return "cancelled";
      // any other failure: fall through to copying
    }
  }
  await navigator.clipboard.writeText(`${text} ${url}`);
  return "copied";
}
