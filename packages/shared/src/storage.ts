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

/**
 * Shrinks an image in the browser before upload so students on limited
 * data don't upload 5 MB camera photos. Returns WebP when supported, else JPEG.
 */
export async function compressImage(
  file: Blob,
  { maxEdge = 1080, quality = 0.72 }: { maxEdge?: number; quality?: number } = {},
): Promise<{ blob: Blob; width: number; height: number; ext: 'webp' | 'jpg' }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  const webp = await toBlob('image/webp');
  if (webp && webp.type === 'image/webp') return { blob: webp, width, height, ext: 'webp' };
  const jpg = await toBlob('image/jpeg');
  if (!jpg) throw new Error('Could not compress image');
  return { blob: jpg, width, height, ext: 'jpg' };
}
