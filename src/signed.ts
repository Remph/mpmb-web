// Numbers with their sign, written one way in every place: "+3", "−1". A hyphen ("-1") is shorter and sits lower
// than the plus beside it, so the app writes the real minus sign, as the sheet does for modifiers.

/** The minus sign, U+2212. */
export const MINUS = '\u2212';

/**
 * "+3", "−1", "+0". `zero` replaces "+0" where 0 means "nothing" (an empty boost: "0"); `locale` writes a decimal
 * the player's way ("+1,5" in German). Without a locale the digits stay plain, so 1000 is never "1,000".
 */
export function signed(n: number, { zero = '+0', locale }: { zero?: string; locale?: string } = {}): string {
  if (n === 0) return zero;
  const digits = locale ? Math.abs(n).toLocaleString(locale) : String(Math.abs(n));
  return `${n < 0 ? MINUS : '+'}${digits}`;
}

/**
 * A bonus as the player typed it, with its sign: "2" is "+2", "-2" is "−2"; anything else stays as it is ("Cha",
 * "+1d4").
 * Try it: https://regex101.com/?regex=%5E-(%3F%3D%5Cd)&testString=-2
 */
export const signedText = (text: string): string => (/^\d/.test(text) ? `+${text}` : text.replace(/^-(?=\d)/, MINUS));
