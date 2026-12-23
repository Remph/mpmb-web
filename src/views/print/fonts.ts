// The print sheet's fonts, loaded before anybody prints. A browser fetches a font file only once a letter on screen
// needs it, and Chrome fetches nothing while it prints (pictures.ts): a letter that is only on paper, like the "ƒ" of a
// costly spell component or the "Š" of a name in the backstory, came out in another font on the first print.

/** The weights of the text. */
const TEXT = [400, 700, 800];
/** One letter from each of a weight's two files (latin and latin-ext). */
const LETTERS = 'aŠ';
/** The headings' letters (print.css, --p-letters): one variable file, which the screen shows only in one theme. */
const HEADINGS = "900 1em 'Recursive Variable'";

export function loadPrintFonts(): void {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font');
  // Without the network the letters print in the next font of the list, as they would have anyway.
  for (const font of [HEADINGS, ...TEXT.map((weight) => `${weight} 1em ${family}`)])
    document.fonts.load(font, LETTERS).catch(() => {});
}
