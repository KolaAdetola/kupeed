"use client";

import type { Photo } from "@campus/shared";
import { ProfilePhoto } from "@/components/profile-photo";
import { cx } from "@/components/ui";

/** A round photo (shimmer while it loads, a friendly character only when there's no photo). No names, no badges. */
export function PhotoCircle({ photo, className }: { photo: Photo | undefined; className?: string }) {
  return <ProfilePhoto photo={photo} className={cx("rounded-full", className)} />;
}
