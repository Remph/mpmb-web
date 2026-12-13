// What MPMB's scripts do differently since the reference characters were saved in Acrobat (v24.2.0).
// The reference PDFs stay as Acrobat made them; the tests that compare against them first apply the
// changes listed here, so only a difference nobody explained fails.

/**
 * v24.2.1 (upstream d9d0312, "Fix `genericSpellDmgEdit` adding extra commas"): a damage spell's short
 * description lost the stray comma after "dmg". Acrobat's v24.2.0 text "2d6+3 Acid dmg,; save half" is
 * "2d6+3 Acid dmg; save half" now, "dmg,, no" is "dmg, no" and "dmg, & -3 m spd" is "dmg & -3 m spd".
 * Try it: https://regex101.com/?regex=dmg%2C(%3F%3D%5B%3B%2C%5D%7C+%26)&testString=Acid+dmg%2C%3B+save%0ALightning+dmg%2C%2C+no%0ACold+dmg%2C+%26+-3%0AFire+dmg%2C+save
 */
const SPELL_DMG_COMMA = /dmg,(?=[;,]| &)/g;

/** A value from a v24.2.0 reference sheet as the current scripts would write it. */
export function asCurrentScripts(value: string): string {
  return value.replace(SPELL_DMG_COMMA, 'dmg');
}
