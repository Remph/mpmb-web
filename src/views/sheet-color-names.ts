import type { Texts } from '../i18n.ts';
import type { SheetColorChoice } from '../look.ts';

/** The name of each of MPMB's sheet colours in the app's language. */
export function sheetColorName(t: Texts, color: SheetColorChoice): string {
  return {
    aqua: t.sheetColorAqua,
    blue: t.sheetColorBlue,
    brown: t.sheetColorBrown,
    gray: t.sheetColorGray,
    green: t.sheetColorGreen,
    orange: t.sheetColorOrange,
    pink: t.sheetColorPink,
    purple: t.sheetColorPurple,
    red: t.sheetColorRed,
    teal: t.sheetColorTeal,
    yellow: t.sheetColorYellow,
  }[color];
}
