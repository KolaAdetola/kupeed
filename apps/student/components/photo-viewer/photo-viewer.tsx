"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { copy, type Photo } from "@campus/shared";
import { useSignedUrls } from "@/lib/use-signed-urls";
import { usePose } from "@/lib/motion";
import { cx } from "@/components/ui";

const c = copy.photoViewer;

export type ViewerPhoto = Pick<Photo, "path" | "thumb"> & { w?: number | null; h?: number | null };

const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const OPEN_S = 0.24; // under the 300ms UI limit (rule 11)
const SWIPE_FRACTION = 0.2;
const DISMISS_PX = 110;

/** Where the image sits on screen when it's not zoomed: the photo's own shape (4:5 if unknown), as big as fits. */
function fittedRect(photo: ViewerPhoto | undefined, vw: number, vh: number) {
  const ratio = photo?.w && photo?.h ? photo.w / photo.h : 4 / 5;
  const maxW = vw;
  const maxH = vh - 140; // room for the close button and the dots
  const w = Math.min(maxW, maxH * ratio);
  const h = w / ratio;
  return { w, h, left: (vw - w) / 2, top: (vh - h) / 2 };
}

/**
 * Full-screen photo viewer. Opens with a zoom from the photo that was tapped (`origin`), and closes back into it.
 * Swipe sideways between photos, pinch or double-tap to zoom (then drag to look around), swipe down or X to close.
 * Keyboard: arrows, Escape, + and -. Reduced motion: it fades instead of moving.
 * Only the photos it's given (approved ones from profile_card) through the same signed URLs as everywhere else. No download.
 */
export function PhotoViewer({
  photos,
  startIndex = 0,
  name,
  origin,
  onClose,
}: {
  photos: ViewerPhoto[];
  startIndex?: number;
  name: string;
  /** The element that was tapped, for the zoom in and out. */
  origin?: HTMLElement | null;
  onClose: () => void;
}) {
  const { reduce } = usePose();
  const [index, setIndex] = useState(Math.min(Math.max(startIndex, 0), Math.max(photos.length - 1, 0)));
  const [size, setSize] = useState({ w: 0, h: 0 });
  const urls = useSignedUrls(photos.map((p) => p.path));
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const closing = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // The whole stage (open/close zoom and swipe-down), the strip (sideways swipe) and the current photo (zoom and pan).
  const stageX = useMotionValue(0);
  const stageY = useMotionValue(0);
  const stageScale = useMotionValue(1);
  const backdrop = useMotionValue(0);
  const stripX = useMotionValue(0);
  const zoom = useMotionValue(1);
  const panX = useMotionValue(0);
  const panY = useMotionValue(0);
  const chrome = useTransform(backdrop, [0, 1], [0, 1]);

  const count = photos.length;
  const current = photos[index];

  // Measure the screen (and follow rotation).
  useLayoutEffect(() => {
    const measure = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  /** The transform that puts the stage exactly over the tapped thumbnail. */
  const originPose = useCallback(() => {
    if (!origin || !size.w) return null;
    const r = origin.getBoundingClientRect();
    if (!r.width) return null;
    const f = fittedRect(current, size.w, size.h);
    return {
      x: r.left + r.width / 2 - (f.left + f.w / 2),
      y: r.top + r.height / 2 - (f.top + f.h / 2),
      scale: Math.max(r.width / f.w, r.height / f.h),
    };
  }, [origin, size, current]);

  // Open: zoom from the thumbnail (or just fade in with reduced motion). Lock the page scroll, focus Close.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current || !size.w) return;
    opened.current = true;
    const from = reduce ? null : originPose();
    if (from) {
      stageX.set(from.x);
      stageY.set(from.y);
      stageScale.set(from.scale);
      animate(stageX, 0, { duration: OPEN_S, ease: [0.2, 0.8, 0.2, 1] });
      animate(stageY, 0, { duration: OPEN_S, ease: [0.2, 0.8, 0.2, 1] });
      animate(stageScale, 1, { duration: OPEN_S, ease: [0.2, 0.8, 0.2, 1] });
    }
    animate(backdrop, 1, { duration: reduce ? 0.15 : OPEN_S });
  }, [size.w, reduce, originPose, stageX, stageY, stageScale, backdrop]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  // Preload the photos either side, so a swipe never shows an empty frame.
  useEffect(() => {
    for (const i of [index + 1, index - 1]) {
      const url = photos[i] && urls[photos[i].path];
      if (url) {
        const img = new Image();
        img.decoding = "async";
        img.src = url;
      }
    }
  }, [index, photos, urls]);

  const resetZoom = useCallback(
    (instant = false) => {
      for (const [mv, to] of [
        [zoom, 1],
        [panX, 0],
        [panY, 0],
      ] as const) {
        if (instant || reduce) mv.set(to);
        else animate(mv, to, { duration: 0.2 });
      }
    },
    [zoom, panX, panY, reduce],
  );

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const done = () => onClose();
    const to = reduce ? null : index === startIndex ? originPose() : null;
    if (to && zoom.get() <= 1.01) {
      animate(stageX, to.x, { duration: OPEN_S });
      animate(stageY, to.y, { duration: OPEN_S });
      animate(stageScale, to.scale, { duration: OPEN_S });
      animate(backdrop, 0, { duration: OPEN_S, onComplete: done });
    } else {
      animate(backdrop, 0, { duration: reduce ? 0.15 : 0.2, onComplete: done });
    }
  }, [reduce, index, startIndex, originPose, zoom, stageX, stageY, stageScale, backdrop, onClose]);

  const go = useCallback(
    (dir: 1 | -1) => {
      const next = index + dir;
      if (next < 0 || next >= count) {
        if (!reduce) animate(stripX, 0, { duration: 0.2 });
        else stripX.set(0);
        return;
      }
      resetZoom(true);
      if (reduce || !size.w) {
        stripX.set(0);
        setIndex(next);
        return;
      }
      animate(stripX, -dir * size.w, {
        duration: 0.22,
        ease: [0.2, 0.8, 0.2, 1],
        onComplete: () => {
          setIndex(next);
          stripX.set(0);
        },
      });
    },
    [index, count, reduce, size.w, stripX, resetZoom],
  );

  // ---- Gestures ---------------------------------------------------------------------------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    mode: "none" | "swipe" | "dismiss" | "pan" | "pinch";
    startX: number;
    startY: number;
    startT: number;
    moved: boolean;
    pinchDist: number;
    pinchZoom: number;
    panX: number;
    panY: number;
  }>({ mode: "none", startX: 0, startY: 0, startT: 0, moved: false, pinchDist: 0, pinchZoom: 1, panX: 0, panY: 0 });
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  const clampPan = useCallback(
    (x: number, y: number, z: number) => {
      const f = fittedRect(current, size.w, size.h);
      const maxX = Math.max(0, (f.w * z - size.w) / 2);
      const maxY = Math.max(0, (f.h * z - size.h) / 2);
      return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
    },
    [current, size],
  );

  function setZoomAround(z: number, cx0: number, cy0: number) {
    // Keep the point under (cx0, cy0) where it is while zooming about the centre of the screen.
    const nz = Math.min(MAX_ZOOM, Math.max(1, z));
    const px = cx0 - size.w / 2;
    const py = cy0 - size.h / 2;
    const k = nz / zoom.get();
    const p = clampPan(px - (px - panX.get()) * k, py - (py - panY.get()) * k, nz);
    return { z: nz, x: p.x, y: p.y };
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      g.mode = "pinch";
      g.pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      g.pinchZoom = zoom.get();
      g.panX = panX.get();
      g.panY = panY.get();
      g.moved = true;
      return;
    }
    g.mode = "none";
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.startT = performance.now();
    g.moved = false;
    g.panX = panX.get();
    g.panY = panY.get();
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g.mode === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const z = Math.min(MAX_ZOOM, Math.max(1, (g.pinchZoom * dist) / g.pinchDist));
      const p = setZoomAround(z, (a.x + b.x) / 2, (a.y + b.y) / 2);
      zoom.set(p.z);
      panX.set(p.x);
      panY.set(p.y);
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 8) return;
    g.moved = true;
    if (g.mode === "none") {
      if (zoom.get() > 1.01) g.mode = "pan";
      else if (Math.abs(dx) > Math.abs(dy)) g.mode = "swipe";
      else if (dy > 0) g.mode = "dismiss";
      else return;
    }
    if (g.mode === "pan") {
      const p = clampPan(g.panX + dx, g.panY + dy, zoom.get());
      panX.set(p.x);
      panY.set(p.y);
    } else if (g.mode === "swipe") {
      // Resist at the ends, so it's clear there's nothing more that way.
      const atEnd = (dx > 0 && index === 0) || (dx < 0 && index === count - 1);
      stripX.set(atEnd ? dx * 0.3 : dx);
    } else if (g.mode === "dismiss") {
      stageY.set(Math.max(0, dy));
      backdrop.set(Math.max(0.2, 1 - dy / (size.h * 0.6)));
    }
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g.mode === "pinch") {
      if (pointers.current.size === 0) {
        if (zoom.get() < 1.05) resetZoom();
        g.mode = "none";
      } else {
        // One finger still down: carry on as a pan from here.
        const [rest] = [...pointers.current.values()];
        g.mode = "pan";
        g.startX = rest.x;
        g.startY = rest.y;
        g.panX = panX.get();
        g.panY = panY.get();
      }
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const dt = Math.max(1, performance.now() - g.startT);
    if (g.mode === "swipe") {
      const fast = Math.abs(dx) / dt > 0.5;
      if (Math.abs(dx) > size.w * SWIPE_FRACTION || (fast && Math.abs(dx) > 30)) go(dx < 0 ? 1 : -1);
      else animate(stripX, 0, { duration: 0.2 });
    } else if (g.mode === "dismiss") {
      if (dy > DISMISS_PX || (dy / dt > 0.6 && dy > 40)) close();
      else {
        animate(stageY, 0, { duration: 0.2 });
        animate(backdrop, 1, { duration: 0.2 });
      }
    } else if (!g.moved) {
      // A tap. Two quick taps close together zoom in (or back out).
      const now = performance.now();
      const prev = lastTap.current;
      if (prev && now - prev.t < 300 && Math.hypot(prev.x - e.clientX, prev.y - e.clientY) < 30) {
        lastTap.current = null;
        if (zoom.get() > 1.01) resetZoom();
        else {
          const p = setZoomAround(DOUBLE_TAP_ZOOM, e.clientX, e.clientY);
          for (const [mv, to] of [
            [zoom, p.z],
            [panX, p.x],
            [panY, p.y],
          ] as const) {
            if (reduce) mv.set(to);
            else animate(mv, to, { duration: 0.22 });
          }
        }
      } else {
        lastTap.current = { t: now, x: e.clientX, y: e.clientY };
      }
    }
    g.mode = "none";
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      go(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(-1);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      const p = setZoomAround(zoom.get() + 0.5, size.w / 2, size.h / 2);
      zoom.set(p.z);
      panX.set(p.x);
      panY.set(p.y);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      const z = zoom.get() - 0.5;
      if (z <= 1.01) resetZoom();
      else {
        const p = setZoomAround(z, size.w / 2, size.h / 2);
        zoom.set(p.z);
        panX.set(p.x);
        panY.set(p.y);
      }
    } else if (e.key === "Tab") {
      // Keep focus inside the viewer.
      const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [])];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  if (typeof document === "undefined" || !count) return null;
  const f = fittedRect(current, size.w || 1, size.h || 1);

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={c.label(name)}
      // Focusable, so a tap or swipe on the photo keeps focus inside and the keys keep working.
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-70 select-none outline-none"
    >
      <motion.div aria-hidden className="absolute inset-0 bg-indigo-deep" style={{ opacity: backdrop }} />

      {/* The stage: everything that zooms in from the thumbnail and slides down to close. */}
      <motion.div
        className="absolute inset-0 touch-none overflow-hidden"
        style={{ x: stageX, y: stageY, scale: stageScale }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <motion.div className="absolute inset-0" style={{ x: stripX }}>
          {[index - 1, index, index + 1].map((i) => {
            const p = photos[i];
            if (!p) return null;
            const url = urls[p.path];
            const r = fittedRect(p, size.w || 1, size.h || 1);
            const isCurrent = i === index;
            return (
              <div
                key={p.path}
                className="absolute"
                style={{ left: r.left + (i - index) * (size.w || 0), top: r.top, width: r.w, height: r.h }}
                aria-hidden={!isCurrent}
              >
                <motion.div className="size-full" style={isCurrent ? { scale: zoom, x: panX, y: panY } : undefined}>
                  {!loaded[p.path] && <span aria-hidden className="absolute inset-0 animate-pulse rounded-2xl bg-cream/10 motion-reduce:animate-none" />}
                  {url && (
                    // Signed URLs change hourly, so plain <img> beats the image optimiser here. Not draggable: no save-by-drag.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={url}
                      alt={isCurrent ? c.alt(name, i + 1, count) : ""}
                      draggable={false}
                      decoding="async"
                      onLoad={() => setLoaded((cur) => ({ ...cur, [p.path]: true }))}
                      onContextMenu={(e) => e.preventDefault()}
                      className={cx(
                        "pointer-events-none size-full object-contain transition-opacity duration-200 motion-reduce:transition-none [-webkit-touch-callout:none]",
                        loaded[p.path] ? "opacity-100" : "opacity-0",
                      )}
                    />
                  )}
                </motion.div>
              </div>
            );
          })}
        </motion.div>
      </motion.div>

      {/* Controls: they fade with the backdrop and never zoom. */}
      <motion.div className="pointer-events-none absolute inset-0" style={{ opacity: chrome }}>
        <div className="pointer-events-auto absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 left-3 flex items-center justify-between">
          <p aria-live="polite" className="rounded-full bg-indigo-deep/70 px-3 py-1 text-sm font-bold text-cream">
            {c.position(index + 1, count)}
          </p>
          <button
            ref={closeRef}
            type="button"
            aria-label={c.close}
            onClick={close}
            className="flex size-12 items-center justify-center rounded-full bg-indigo-deep/70 text-cream"
          >
            <X aria-hidden className="size-6" />
          </button>
        </div>

        {count > 1 && (
          <>
            <button
              type="button"
              aria-label={c.prev}
              disabled={index === 0}
              onClick={() => go(-1)}
              className="pointer-events-auto absolute top-1/2 left-2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-indigo-deep/70 text-cream disabled:opacity-30 sm:flex"
            >
              <ChevronLeft aria-hidden className="size-6" />
            </button>
            <button
              type="button"
              aria-label={c.next}
              disabled={index === count - 1}
              onClick={() => go(1)}
              className="pointer-events-auto absolute top-1/2 right-2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-indigo-deep/70 text-cream disabled:opacity-30 sm:flex"
            >
              <ChevronRight aria-hidden className="size-6" />
            </button>
            <ul
              className="pointer-events-auto absolute inset-x-0 flex justify-center"
              style={{ top: Math.min((size.h || 0) - 64, f.top + f.h + 12) }}
            >
              {photos.map((p, i) => (
                <li key={p.path}>
                  <button
                    type="button"
                    aria-label={c.goTo(i + 1)}
                    aria-current={i === index ? "true" : undefined}
                    onClick={() => {
                      if (i === index) return;
                      resetZoom(true);
                      stripX.set(0);
                      setIndex(i);
                    }}
                    className="flex size-11 items-center justify-center"
                  >
                    <span className={cx("block size-2 rounded-full", i === index ? "bg-cream" : "bg-cream/40")} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="sr-only">{c.hint}</p>
      </motion.div>
    </div>,
    document.body,
  );
}

/** Opens the viewer from any tapped photo: `open(photos, index, element)`, and render `viewer` somewhere. */
export function usePhotoViewer(name: string) {
  const [state, setState] = useState<{ photos: ViewerPhoto[]; index: number; origin: HTMLElement | null } | null>(null);
  const open = useCallback((photos: ViewerPhoto[], index: number, origin: HTMLElement | null) => {
    if (photos.length) setState({ photos, index, origin });
  }, []);
  /** Swap in a fuller list once it arrives (the chat header starts with one photo, then loads the rest). */
  const update = useCallback((photos: ViewerPhoto[]) => {
    setState((cur) => (cur && photos.length ? { ...cur, photos } : cur));
  }, []);
  const viewer = state ? (
    <PhotoViewer photos={state.photos} startIndex={state.index} name={name} origin={state.origin} onClose={() => setState(null)} />
  ) : null;
  return { open, update, viewer, isOpen: state !== null };
}
