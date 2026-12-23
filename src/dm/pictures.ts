// The picture of a monster, an NPC or an item: the game master's own (a small copy, kept as text right in the data, so
// it goes into the campaign file with everything else), an icon picked by hand, or nothing, and then the icon its name
// and kind ask for (icons.ts). An NPC and an item carry theirs; a monster's are kept beside the monsters
// (monster-pictures.svelte.ts), since one that comes with the app can't be changed.
import { isIconKey, type IconKey } from './icons.ts';

/** "data:image/webp;base64,…" for a picture, "icon:wolf" for an icon. */
export type Picture = string;

const ICON = 'icon:';
export const iconPicture = (key: IconKey): Picture => `${ICON}${key}`;

/** A picture is kept as a square this many pixels wide: sharp at its largest (4 rem) on a dense screen. */
export const PICTURE_SIZE = 256;
/** The longest text a picture may be. One of PICTURE_SIZE takes some 10,000 to 40,000. */
export const MAX_PICTURE = 200_000;

/**
 * A small picture as text, of the kinds the app writes.
 * Matches "data:image/webp;base64,UklGRg=="; doesn't match "data:image/svg+xml;base64,PHN2Zz4=" or "https://a.b/c.png".
 * Try it: https://regex101.com/?regex=%5Edata%3Aimage%5C%2F%28%3F%3Awebp%7Cjpeg%7Cpng%29%3Bbase64%2C%5BA-Za-z0-9%2B%2F%5D%2B%3D%7B0%2C2%7D%24&testString=data%3Aimage%2Fwebp%3Bbase64%2CUklGRg%3D%3D
 */
const DATA = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

/** A picture from a file, or null when it is none: only what the app writes itself is ever drawn. */
export function pictureFrom(value: unknown): Picture | null {
  if (typeof value !== 'string' || value.length > MAX_PICTURE) return null;
  if (value.startsWith(ICON)) return isIconKey(value.slice(ICON.length)) ? value : null;
  return DATA.test(value) ? value : null;
}

/** What to draw: the game master's own picture, or an icon. An icon this build doesn't know is as good as none. */
export function drawnAs(picture: Picture | null | undefined, usual: IconKey): { src: string } | { icon: IconKey } {
  if (!picture) return { icon: usual };
  if (!picture.startsWith(ICON)) return { src: picture };
  const key = picture.slice(ICON.length);
  return { icon: isIconKey(key) ? key : usual };
}

/** The square of a picture that is kept: the middle, or the upper part of a tall one, where the face is. */
export function cropOf(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.min(width, height);
  const FROM_TOP = 0.15;
  return { x: (width - size) / 2, y: (height - size) * FROM_TOP, size };
}
