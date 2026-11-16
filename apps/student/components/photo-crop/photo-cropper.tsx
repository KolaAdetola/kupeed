"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Cropper from "react-easy-crop";
import { RotateCw, RotateCcw, X } from "lucide-react";
import {
  PHOTO_FRAMES,
  PHOTO_LIMITS,
  PhotoError,
  copy,
  drawPreview,
  exportCropped,
  prepareSource,
  releaseSource,
  rotateSource,
  type CropSource,
  type CroppedUpload,
  type PhotoFrameKind,
  type PhotoRejection,
  type PixelArea,
} from "@campus/shared";
import { Button, Spinner, cx } from "@/components/ui";

const c = copy.photoCrop;
const KEY_STEP = 12;

/** A small canvas that draws one live preview of the current crop. */
function Preview({ source, area, ratio, circle, label, width }: { source: CropSource; area: PixelArea; ratio: number; circle?: boolean; label: string; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round(width / ratio);
  useEffect(() => {
    if (ref.current) drawPreview(source.canvas, area, ref.current, ratio, circle);
  }, [source, area, ratio, circle]);
  return (
    <figure className="flex flex-col items-center gap-1">
      <canvas ref={ref} width={width * 2} height={height * 2} style={{ width, height }} className={cx("bg-sunk", circle ? "rounded-full" : "rounded-xl")} />
      <figcaption className="text-xs font-semibold text-muted">{label}</figcaption>
    </figure>
  );
}

/**
 * A full-screen crop screen. It opens on a file (or a blob of the current photo), shows the frame for this kind of photo
 * with the outside darkened, and returns only the cropped, compressed result: the original is never uploaded.
 * `circle` draws the avatar circle inside the frame (the first profile photo). Drag, pinch or scroll to move and zoom;
 * a zoom slider, rotate and reset for everyone else; arrow keys, + and -, Esc from the keyboard.
 */
export function PhotoCropper({
  file,
  kind,
  circle = false,
  onUse,
  onChooseAnother,
  onCancel,
}: {
  file: Blob;
  kind: PhotoFrameKind;
  circle?: boolean;
  onUse: (upload: CroppedUpload) => Promise<void> | void;
  onChooseAnother: () => void;
  onCancel: () => void;
}) {
  const frame = PHOTO_FRAMES[kind];
  const [original, setOriginal] = useState<CropSource | null>(null);
  const [problem, setProblem] = useState<PhotoRejection | "failed" | null>(null);
  const [turns, setTurns] = useState(0);
  const [source, setSource] = useState<CropSource | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(PHOTO_LIMITS.zoomMin);
  const [area, setArea] = useState<PixelArea | null>(null);
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Open the file: check it, decode it with its orientation, make the working copy.
  useEffect(() => {
    let alive = true;
    let made: CropSource | null = null;
    prepareSource(file).then(
      (src) => {
        made = src;
        if (!alive) return releaseSource(src);
        setOriginal(src);
        setSource(src);
      },
      (e) => alive && setProblem(e instanceof PhotoError ? e.reason : "failed"),
    );
    return () => {
      alive = false;
      releaseSource(made);
    };
  }, [file]);

  // A rotated copy (the original is kept so Reset can come back to it).
  useEffect(() => {
    if (!original) return;
    let alive = true;
    let made: CropSource | null = null;
    if (turns === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- switching back to the untouched copy
      setSource(original);
      return;
    }
    rotateSource(original, turns).then((src) => {
      made = src;
      if (!alive) return releaseSource(src);
      setSource(src);
      setCrop({ x: 0, y: 0 });
      setZoom(PHOTO_LIMITS.zoomMin);
    });
    return () => {
      alive = false;
      releaseSource(made);
    };
  }, [original, turns]);

  // Focus the screen when it opens, give focus back when it closes, and keep the page behind from scrolling.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  const onComplete = useCallback((_: unknown, pixels: PixelArea) => setArea(pixels), []);
  const clampZoom = (z: number) => Math.min(PHOTO_LIMITS.zoomMax, Math.max(PHOTO_LIMITS.zoomMin, z));

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      return onCancel();
    }
    if ((e.target as HTMLElement).tagName === "INPUT") return; // the slider keeps its own arrow keys
    const move: Record<string, [number, number]> = { ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0], ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP] };
    if (move[e.key]) {
      e.preventDefault();
      const [dx, dy] = move[e.key];
      setCrop((cur) => ({ x: cur.x + dx, y: cur.y + dy }));
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      setZoom((z) => clampZoom(z + 0.1));
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      setZoom((z) => clampZoom(z - 0.1));
    }
  }

  // A ref, not just state: a fast double tap fires twice before `busy` re-renders, and each tap used to upload a copy.
  const using = useRef(false);
  async function use() {
    if (!source || !area || using.current) return;
    using.current = true;
    setBusy(true);
    try {
      await onUse(await exportCropped(source, area, kind));
    } catch {
      setProblem("failed");
    } finally {
      using.current = false;
      setBusy(false);
    }
  }

  function reset() {
    setTurns(0);
    setCrop({ x: 0, y: 0 });
    setZoom(PHOTO_LIMITS.zoomMin);
  }

  const title = kind === "photo" ? c.titlePhoto : c.titleBanner;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-50 flex flex-col bg-surface text-ink outline-none"
    >
      <header className="flex items-center gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <button type="button" aria-label={c.cancel} onClick={onCancel} disabled={busy} className="flex size-12 items-center justify-center rounded-2xl bg-card shadow-soft disabled:opacity-50">
          <X aria-hidden className="size-5" />
        </button>
        <h2 className="font-display text-xl font-bold">{title}</h2>
      </header>

      {problem ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
          <p role="alert" className="max-w-sm text-lg font-semibold">
            {problem === "failed" ? c.failed : c.problems[problem]}
          </p>
          <Button onClick={onChooseAnother}>{c.chooseAnother}</Button>
        </div>
      ) : !source ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner label={c.loading} />
        </div>
      ) : (
        <>
          {/* The cropper: the frame is dark outside and the photo moves under it. */}
          <div
            tabIndex={0}
            aria-label={c.editorLabel}
            className="relative mx-4 min-h-0 flex-1 overflow-hidden rounded-2xl bg-indigo-deep"
          >
            <Cropper
              image={source.url}
              crop={crop}
              zoom={zoom}
              minZoom={PHOTO_LIMITS.zoomMin}
              maxZoom={PHOTO_LIMITS.zoomMax}
              aspect={frame.ratio}
              showGrid={false}
              onCropChange={setCrop}
              onZoomChange={(z) => setZoom(clampZoom(z))}
              onCropComplete={onComplete}
              classes={{
                cropAreaClassName: cx(
                  "rounded-2xl border-2 border-white/90",
                  // The avatar: a circle as wide as the frame, in the middle of it.
                  circle && "after:absolute after:top-1/2 after:left-0 after:aspect-square after:w-full after:-translate-y-1/2 after:rounded-full after:border-2 after:border-dashed after:border-white after:content-['']",
                ),
              }}
            />
          </div>

          <div className="flex flex-col gap-3 px-4 pt-3">
            <p className="text-sm text-muted">{circle ? c.circleHint : c.help}</p>

            <div className="flex items-center gap-3">
              <label htmlFor="crop-zoom" className="text-sm font-bold">{c.zoom}</label>
              <input
                id="crop-zoom"
                type="range"
                min={PHOTO_LIMITS.zoomMin}
                max={PHOTO_LIMITS.zoomMax}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                aria-valuetext={`${zoom.toFixed(1)}×`}
                className="h-11 flex-1 accent-coral"
              />
              <button type="button" aria-label={c.rotate} onClick={() => setTurns((t) => (t + 1) % 4)} className="flex size-11 items-center justify-center rounded-full bg-sunk ring-2 ring-outline">
                <RotateCw aria-hidden className="size-5" />
              </button>
              <button type="button" aria-label={c.reset} onClick={reset} className="flex size-11 items-center justify-center rounded-full bg-sunk ring-2 ring-outline">
                <RotateCcw aria-hidden className="size-5" />
              </button>
            </div>

            {area && (
              <div role="group" aria-label={c.previews} className="flex items-end justify-center gap-5">
                {kind === "photo" ? (
                  <>
                    <Preview source={source} area={area} ratio={PHOTO_FRAMES.previews.feedCard} label={c.previewCard} width={112} />
                    {circle && <Preview source={source} area={area} ratio={1} circle label={c.previewCircle} width={56} />}
                  </>
                ) : (
                  <>
                    <Preview source={source} area={area} ratio={PHOTO_FRAMES.previews.bannerHero} label={c.previewHero} width={64} />
                    <Preview source={source} area={area} ratio={PHOTO_FRAMES.previews.bannerStrip} label={c.previewStrip} width={150} />
                  </>
                )}
              </div>
            )}
          </div>

          <footer className="flex flex-col gap-2 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={use}
              disabled={busy || !area}
              className="flex h-14 items-center justify-center rounded-full bg-coral text-lg font-bold text-ink-fixed disabled:opacity-60"
            >
              {busy ? c.using : c.use}
            </button>
            <Button variant="ghost" onClick={onChooseAnother} disabled={busy}>
              {c.chooseAnother}
            </Button>
          </footer>
        </>
      )}
    </div>
  );
}
