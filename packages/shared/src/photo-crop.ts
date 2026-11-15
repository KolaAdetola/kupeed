import { PHOTO_FRAMES, PHOTO_LIMITS, avatarRegion, type PhotoFrameKind, type PixelArea } from './photo-frames';
import { compressImage, type CompressedImage } from './storage';

/**
 * The crop pipeline, all in the browser, before anything is uploaded:
 *   prepareSource()  checks the file, decodes it with its orientation applied and makes a working copy (never the original)
 *   rotateSource()   turns it 90°
 *   exportCropped()  cuts the chosen area to the output size and compresses it (the same compressImage as every upload)
 * Re-encoding from a canvas keeps pixels only: EXIF, GPS and camera details are gone. Only the cropped image is uploaded.
 */

export type PhotoRejection = 'too_big' | 'too_small' | 'unsupported';

export class PhotoError extends Error {
  constructor(public reason: PhotoRejection) {
    super(reason);
    this.name = 'PhotoError';
  }
}

export interface CropSource {
  /** The working copy, orientation applied, at most PHOTO_LIMITS.workEdge on the long side. */
  canvas: HTMLCanvasElement;
  /** A blob: URL of the same pixels, for the cropper to show. Free it with releaseSource(). */
  url: string;
  width: number;
  height: number;
}

export interface CroppedUpload {
  full: CompressedImage;
  /** The square avatar (profile photos only). */
  thumb: CompressedImage | null;
}

const toUrl = (canvas: HTMLCanvasElement) =>
  new Promise<string>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : reject(new PhotoError('unsupported'))), 'image/jpeg', 0.92),
  );

export function releaseSource(src: CropSource | null | undefined) {
  if (src) URL.revokeObjectURL(src.url);
}

export async function prepareSource(file: Blob): Promise<CropSource> {
  if (file.size > PHOTO_LIMITS.maxBytes) throw new PhotoError('too_big');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // A HEIC the browser can't read, a corrupt file, or something that isn't an image.
    throw new PhotoError('unsupported');
  }
  try {
    if (Math.min(bitmap.width, bitmap.height) < PHOTO_LIMITS.minShortSide) throw new PhotoError('too_small');
    const scale = Math.min(1, PHOTO_LIMITS.workEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PhotoError('unsupported');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { canvas, url: await toUrl(canvas), width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

/** A copy turned 90° clockwise `turns` times (0 gives back a copy of the same pixels). */
export async function rotateSource(src: CropSource, turns: number): Promise<CropSource> {
  const n = ((turns % 4) + 4) % 4;
  const swap = n % 2 === 1;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? src.height : src.width;
  canvas.height = swap ? src.width : src.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PhotoError('unsupported');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((n * Math.PI) / 2);
  ctx.drawImage(src.canvas, -src.width / 2, -src.height / 2);
  return { canvas, url: await toUrl(canvas), width: canvas.width, height: canvas.height };
}

/** Draws `area` of the source onto a new canvas of exactly `w`×`h`. */
export function cutArea(src: HTMLCanvasElement, area: PixelArea, w: number, h: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) throw new PhotoError('unsupported');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, area.x, area.y, area.width, area.height, 0, 0, w, h);
  return out;
}

/** Cuts the chosen area to its output size (1080×1350) and compresses it. Profile photos also get the square avatar. */
export async function exportCropped(src: CropSource, area: PixelArea, kind: PhotoFrameKind): Promise<CroppedUpload> {
  const frame = PHOTO_FRAMES[kind].out;
  const framed = cutArea(src.canvas, area, frame.w, frame.h);
  const full = await compressImage(framed, { maxEdge: Math.max(frame.w, frame.h), quality: 0.72 });
  if (kind !== 'photo') return { full, thumb: null };
  // The avatar is the square in the middle of the frame, the part the cropper's circle shows.
  const square = cutArea(framed, avatarRegion(frame.w, frame.h), PHOTO_FRAMES.avatar.out.w, PHOTO_FRAMES.avatar.out.h);
  const thumb = await compressImage(square, { maxEdge: PHOTO_FRAMES.avatar.storedEdge, quality: 0.7 });
  return { full, thumb };
}

/**
 * Draws a live preview: the middle of the crop with the given width ÷ height ratio, the way `object-cover` would show it in
 * a card, a strip or a circle. `circle` clips to a circle.
 */
export function drawPreview(src: HTMLCanvasElement, area: PixelArea, target: HTMLCanvasElement, ratio: number, circle = false) {
  const ctx = target.getContext('2d');
  if (!ctx) return;
  // Largest region of the crop with this ratio, centred.
  let w = area.width;
  let h = w / ratio;
  if (h > area.height) {
    h = area.height;
    w = h * ratio;
  }
  const x = area.x + (area.width - w) / 2;
  const y = area.y + (area.height - h) / 2;
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.save();
  if (circle) {
    ctx.beginPath();
    ctx.arc(target.width / 2, target.height / 2, Math.min(target.width, target.height) / 2, 0, Math.PI * 2);
    ctx.clip();
  }
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(src, x, y, w, h, 0, 0, target.width, target.height);
  ctx.restore();
}
