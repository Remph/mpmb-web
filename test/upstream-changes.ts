// What MPMB's current sheet does differently from the one the reference characters were saved on in
// Acrobat (v24.2.0). The reference PDFs stay as Acrobat made them; the tests that compare against them
// first apply the changes listed here, so only a difference nobody explained fails.

/**
 * v24.2.1 (upstream d9d0312, "Fix `genericSpellDmgEdit` adding extra commas"): a damage spell's short
 * description lost the stray comma after "dmg". Acrobat's v24.2.0 text "2d6+3 Acid dmg,; save half" is
 * "2d6+3 Acid dmg; save half" now, "dmg,, no" is "dmg, no" and "dmg, & -3 m spd" is "dmg & -3 m spd".
 * Try it: https://regex101.com/?regex=dmg%2C(%3F%3D%5B%3B%2C%5D%7C+%26)&testString=Acid+dmg%2C%3B+save%0ALightning+dmg%2C%2C+no%0ACold+dmg%2C+%26+-3%0AFire+dmg%2C+save
 */
const SPELL_DMG_COMMA = /dmg,(?=[;,]| &)/g;

/**
 * The PDFs from v24.2.1 on were saved with a newer Acrobat: a styled label's /RV names it in its header
 * (xfa:APIVersion="Acrobat:26.3.0"; the references say 26.2.0). The app copies that header from the
 * blank sheet, so only the number differs.
 */
const RV_ACROBAT = 'xfa:APIVersion="Acrobat:26.2.0"';
const RV_ACROBAT_NOW = 'xfa:APIVersion="Acrobat:26.3.0"';

/** The sheet names its own version in its info lines ("… Character Record Sheet v24.2.0 (Colorful - A4)"). */
const SHEET_VERSION = 'Character Record Sheet v24.2.0 (';
const SHEET_VERSION_NOW = 'Character Record Sheet v24.2.2 (';

/** A value from a v24.2.0 reference sheet as the current scripts write it on that same sheet. */
export function asCurrentScripts(value: string): string {
  return value.replace(SPELL_DMG_COMMA, 'dmg');
}

/** A value from a v24.2.0 reference sheet as the current sheet and scripts would write it. */
export function asCurrentSheet(value: string): string {
  return asCurrentScripts(value).replaceAll(RV_ACROBAT, RV_ACROBAT_NOW).replaceAll(SHEET_VERSION, SHEET_VERSION_NOW);
}
