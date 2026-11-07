"use client";

import type { Photo } from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { Character } from "@/components/illustrations";
import { cx } from "@/components/ui";

/** A round photo (or a friendly character when there isn't one yet). Just a picture: no names, no badges. */
export function PhotoCircle({ photo, className }: { photo: Photo | undefined; className?: string }) {
  const urls = useSignedUrls([photo?.thumb ?? photo?.path]);
  const src = photo ? urls[photo.thumb ?? photo.path] : undefined;
  return (
    <span className={cx("flex shrink-0 items-end justify-center overflow-hidden rounded-full bg-sunny", className)}>
      {src ? (
        // Signed URLs change hourly, so plain <img> beats the image optimiser here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <Character body="#2EC4A6" skin="#C68B5E" className="h-[90%]" />
      )}
    </span>
  );
}
