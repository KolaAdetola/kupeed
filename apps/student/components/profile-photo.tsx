"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { Photo } from "@campus/shared";
import { useSignedPhotos } from "@/lib/use-signed-urls";
import { Character } from "@/components/illustrations";
import { cx } from "@/components/ui";

type CharacterProps = { body: string; skin: string; hair?: ComponentProps<typeof Character>["hair"]; className?: string };

const DEFAULT_CHARACTER: CharacterProps = { body: "#2EC4A6", skin: "#C68B5E", className: "h-[90%]" };

/**
 * The one place a student's photo is drawn. It never shows the cartoon while the photo is still on its way:
 *   - no photo at all, or the photo can't be loaded → the cartoon character
 *   - waiting for the signed URL or the image → a quiet shimmer block (still under "reduce motion")
 *   - image loaded → it fades in over the shimmer
 * Give it a size and a shape through `className` (it adds position and clipping), so nothing jumps.
 * `size="thumb"` uses the small copy where there is one (avatars); `size="full"` is for the big card.
 */
export function ProfilePhoto({
  photo,
  size = "thumb",
  alt = "",
  className,
  character,
  eager = false,
}: {
  photo: Pick<Photo, "path" | "thumb"> | null | undefined;
  size?: "thumb" | "full";
  alt?: string;
  className?: string;
  character?: CharacterProps;
  /** Load straight away (the big card at the top of the screen). Everything else loads as it nears the screen. */
  eager?: boolean;
}) {
  const path = photo ? (size === "thumb" ? (photo.thumb ?? photo.path) : photo.path) : null;
  const entry = useSignedPhotos(path ? [path] : [])[path ?? ""];
  const url = entry?.url;
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  // A cached image can finish before React attaches onLoad: catch that too.
  useEffect(() => {
    const el = imgRef.current;
    if (el && url && el.complete && el.naturalWidth > 0) setLoadedUrl(url);
  }, [url]);

  const showCharacter = !path || entry?.status === "error" || (url !== undefined && brokenUrl === url);
  const loaded = url !== undefined && loadedUrl === url;
  const ch = { ...DEFAULT_CHARACTER, ...character };

  return (
    <span className={cx("relative block shrink-0 overflow-hidden", className)}>
      {showCharacter ? (
        <span className="absolute inset-0 flex items-end justify-center bg-sunny">
          <Character body={ch.body} skin={ch.skin} hair={ch.hair} className={ch.className} />
        </span>
      ) : (
        <>
          {!loaded && <span aria-hidden className="absolute inset-0 animate-pulse bg-sunk motion-reduce:animate-none" />}
          {url && (
            // Signed URLs change hourly, so plain <img> beats the image optimiser here.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imgRef}
              src={url}
              alt={alt}
              decoding="async"
              loading={eager ? "eager" : "lazy"}
              onLoad={() => setLoadedUrl(url)}
              onError={() => setBrokenUrl(url)}
              className={cx(
                "absolute inset-0 size-full object-cover transition-opacity duration-200 motion-reduce:transition-none",
                loaded ? "opacity-100" : "opacity-0",
              )}
            />
          )}
        </>
      )}
    </span>
  );
}
