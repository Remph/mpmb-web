// The print sheet's pictures, loaded before anybody prints. The sheet is drawn while the browser prints, and Chrome
// loads nothing more then, not even a picture whose data is in the page already: a new <img> stays empty on paper. An
// element that is loaded can still be moved into the sheet, so the sheet gets these instead of making its own.
import type { SheetImages } from '../../engine/types.ts';

/** One element for each place on paper: an element can only be in one. */
export interface PrintPictures {
  /** The small round one beside the name. */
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

/** An attachment that puts the loaded picture into its frame on the sheet. */
export const put = (picture: HTMLImageElement) => (frame: HTMLElement) => {
  frame.append(picture);
  return () => picture.remove();
};
