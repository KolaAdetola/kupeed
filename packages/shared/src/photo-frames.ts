/**
 * Every photo frame in one place, so the cropper and the screens that show the photo can't drift apart.
 *
 *  - photo:  a profile photo is cropped 4:5 portrait and saved at 1080×1350.
 *  - avatar: the round picture (matches, chat, requests) is NOT a second upload. It is the square in the middle of the
 *            primary photo's frame, as wide as the frame, so the cropper draws a circle inside the frame on the first photo
 *            and the thumbnail is cut from exactly that region and saved square (drawn at 800×800, stored at 320×320).
 *  - banner: a banner photo fills the top of a profile (the hero, about 55% of the screen, so close to 4:5) and also
 *            shows as a short wide strip on a match card. It is cropped 4:5 and the cropper previews both.
 *
 * `previews` are the ratios of how a photo really appears on screen (width ÷ height), used only for the live previews:
 * the feed card (a 320px-tall full-width card), the banner hero and the banner strip (96px tall).
 */
export const PHOTO_FRAMES = {
  photo: { ratio: 4 / 5, css: '4 / 5', out: { w: 1080, h: 1350 } },
  avatar: { ratio: 1, css: '1 / 1', out: { w: 800, h: 800 }, storedEdge: 320 },
  banner: { ratio: 4 / 5, css: '4 / 5', out: { w: 1080, h: 1350 } },
  previews: { feedCard: 1.2, bannerHero: 0.84, bannerStrip: 3.6 },
} as const;

export type PhotoFrameKind = 'photo' | 'banner';

/** What a picked file must satisfy before the cropper opens. */
export const PHOTO_LIMITS = {
  maxBytes: 15 * 1024 * 1024,
  /** The short side must be at least this many pixels, or it will look blurry. */
  minShortSide: 400,
  /** The cropper works on a copy no larger than this, so a 48-megapixel camera photo doesn't exhaust a phone's memory. */
  workEdge: 2400,
  zoomMin: 1,
  zoomMax: 4,
} as const;

export interface PixelArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of a crop that becomes the avatar: a square as wide as the frame, centred (so it is what the circle shows). */
export function avatarRegion(width: number, height: number): PixelArea {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, width: side, height: side };
}
