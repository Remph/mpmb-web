// The print sheet's fonts, loaded before anybody prints. A browser fetches a font file only once a letter on screen
// needs it, and Chrome fetches nothing while it prints (pictures.ts): a letter that is only on paper, like the "ƒ" of a
// costly spell component or the "Š" of a name in the backstory, came out in another font on the first print.

/** The weights the sheet uses, and one letter from each of a weight's two files (latin and latin-ext). */
const WEIGHTS = [400, 700, 800];
const LETTERS = 'aŠ';

export function loadPrintFonts(): void {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font');
  // Without the network the letters print in the next font of the list, as they would have anyway.
  for (const weight of WEIGHTS) document.fonts.load(`${weight} 1em ${family}`, LETTERS).catch(() => {});
}
