// The print sheet's pictures, loaded before anybody prints. The sheet is drawn while the browser prints, and Chrome
// loads nothing more then, not even a picture whose data is in the page already: a new <img> stays empty on paper. An
// element that is loaded can still be moved into the sheet, so the sheet gets these instead of making its own.
import type { SheetImages } from '../../engine/types.ts';
import { DEFAULT_FACE } from '../../play/pictures.ts';
import type { Face } from '../../play/pictures.ts';

/** One element for each place on paper: an element can only be in one. */
export interface PrintPictures {
  /** The one beside the name. */
  face: HTMLImageElement | null;
  /** The large one in the Profile part. */
  portrait: HTMLImageElement | null;
  symbol: HTMLImageElement | null;
}

export const NO_PICTURES: PrintPictures = { face: null, portrait: null, symbol: null };

export function loadPictures(images: SheetImages): PrintPictures {
  const load = (image: SheetImages[keyof SheetImages]): HTMLImageElement | null => {
    if (!image) return null;
    const picture = new Image();
    picture.alt = '';
    picture.src = image.src;
    return picture;
  };
  return { face: load(images.portrait), portrait: load(images.portrait), symbol: load(images.symbol) };
}

/**
 * The letters of the headings, loaded before anybody prints for the same reason. The screen uses them in one theme only,
 * so on the others the browser would first ask for them when it is too late.
 */
export async function loadLetters(): Promise<void> {
  await document.fonts.load("900 12pt 'Recursive Variable'");
}

/** How much of the space above the face stays, as the start page places it: a third down. */
const FACE_AT = 0.35;

/**
 * Where a picture that fills its frame has to stand so that the face shows (CSS object-position, in %): the face in the
 * middle and a third down, as far as the picture's edges allow. `picture` and `frame` are width divided by height.
 */
export function facePosition(face: Face, picture: number, frame: number): string {
  const share = (at: number, wanted: number, size: number): number => {
    // The picture is `size` frames long; what sticks out can be moved from 0 to all of it.
    const out = size - 1;
    return out <= 0 ? 50 : Math.round((Math.min(out, Math.max(0, at * size - wanted)) / out) * 100);
  };
  return `${share(face.x, 0.5, picture / frame)}% ${share(face.y, FACE_AT, frame / picture)}%`;
}

/** An attachment that puts the loaded picture into its frame on the sheet; `frame`: the frame's width by its height. */
export const put =
  (picture: HTMLImageElement, frame?: number, face: Face = DEFAULT_FACE) =>
  (element: HTMLElement) => {
    if (frame && picture.naturalHeight)
      picture.style.objectPosition = facePosition(face, picture.naturalWidth / picture.naturalHeight, frame);
    element.append(picture);
    return () => picture.remove();
  };
