import { BadgeCheck } from "lucide-react";
import { copy } from "@campus/shared";
import { cx } from "@/components/ui";

/** The Kupeed logo as a round avatar: the app icon, so it always matches what's on the Home Screen. */
export function KupeedAvatar({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a tiny static icon from /public; next/image adds nothing here
    <img src="/icons/icon-192.png" alt="" width={56} height={56} draggable={false} className={cx("shrink-0 rounded-full bg-coral object-cover", className)} />
  );
}

/** "Kupeed Team" with the verified badge. The badge is labelled for screen readers. */
export function KupeedTeamName({ className }: { className?: string }) {
  return (
    <span className={cx("flex items-center gap-1.5", className)}>
      {copy.announcements.teamName}
      <BadgeCheck aria-label={copy.announcements.official} role="img" className="size-4 shrink-0 fill-mint text-ink-fixed" />
    </span>
  );
}
