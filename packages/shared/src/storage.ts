/**
 * Storage paths must start with the owner's user id; the storage
 * policies in the migration reject anything else.
 */
export const BUCKETS = {
  photos: 'profile-photos',
  studentIds: 'student-ids',
  evidence: 'report-evidence',
  coupleMemories: 'couple-memories',
} as const;

export function ownedPath(userId: string, ext: string) {
  return `${userId}/${crypto.randomUUID()}.${ext}`;
}

export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
  ext: 'webp' | 'jpg';
}

/**
 * Shrinks an image in the browser before upload so students on limited
 * data don't upload 5 MB camera photos. Returns WebP when supported, else JPEG.
 *
 * It takes a file or an already-cropped canvas. Either way the result is drawn onto a fresh canvas and re-encoded, which
 * drops every piece of metadata (EXIF, GPS location, camera details); only pixels are kept. A file is decoded with its
 * orientation applied, so an iPhone photo isn't sideways.
 */
export async function compressImage(
  input: Blob | HTMLCanvasElement,
  { maxEdge = 1080, quality = 0.72 }: { maxEdge?: number; quality?: number } = {},
): Promise<CompressedImage> {
  const bitmap = input instanceof Blob ? await createImageBitmap(input, { imageOrientation: 'from-image' }) : null;
  const srcW = bitmap ? bitmap.width : (input as HTMLCanvasElement).width;
  const srcH = bitmap ? bitmap.height : (input as HTMLCanvasElement).height;
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const width = Math.round(srcW * scale);
  const height = Math.round(srcH * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.drawImage(bitmap ?? (input as HTMLCanvasElement), 0, 0, width, height);
  bitmap?.close();

  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  const webp = await toBlob('image/webp');
  if (webp && webp.type === 'image/webp') return { blob: webp, width, height, ext: 'webp' };
  const jpg = await toBlob('image/jpeg');
  if (!jpg) throw new Error('Could not compress image');
  return { blob: jpg, width, height, ext: 'jpg' };
}
