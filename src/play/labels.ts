// Texts the play view, the print sheet and the Build screen show for values MPMB keeps in English or as
// numbers. One place, so the same value reads the same on every screen.
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import { localMeasures } from '../decimals.ts';
import { recoveryKind } from './read.ts';

/** MPMB's usual recovery texts in the page's language, any other as MPMB wrote it ("7 days"). */
export function recoveryText(recovery: string, t: Texts): string {
  const kind = recoveryKind(recovery);
  if (kind === 'long') return t.recoveryLong;
  if (kind === 'short') return t.recoveryShort;
  if (kind === 'dawn') return t.recoveryDawn;
  return recovery;
}

/** A spell level's heading: "Cantrips" for 0, "Level 3" (or "3. Grad") for the others. */
export const spellLevelName = (level: number, t: Texts): string =>
  level === 0 ? t.cantrips : fill(t.slotLevel, { count: level });

const SCHOOLS = [
  'Abjuration',
  'Conjuration',
  'Divination',
  'Enchantment',
  'Evocation',
  'Illusion',
  'Necromancy',
  'Transmutation',
] as const;

/** A school of magic in the page's language; one of an add-on script's own as it is. */
export function schoolName(school: string, t: Texts): string {
  const known = SCHOOLS.find((one) => one === school);
  return known ? t[`school_${known}`] : school;
}

/** The kind of action a casting time is, for its name and its colour; null for "1 min" and the like. */
export const CASTING_KINDS = { Act: 'action', Bns: 'bonus', React: 'reaction' } as const;
const CASTING_NAMES = { Act: 'action', Bns: 'bonusAction', React: 'reaction' } as const satisfies Record<
  string,
  keyof Texts
>;

/** MPMB's short casting time in the page's language ("Bns" is "Bonus action"), a longer one as it is. */
export const castingTime = (time: string, t: Texts): string =>
  time in CASTING_NAMES ? t[CASTING_NAMES[time as keyof typeof CASTING_NAMES]] : time;

/** MPMB's range: "Self" and "Touch" in the page's language, "S:9-m rad" (an area around the caster) as "Self, 9-m rad". */
export function spellRangeText(range: string, t: Texts): string {
  if (range === 'Self') return t.spellSelf;
  if (range === 'Touch') return t.spellTouch;
  return localMeasures(range, t.locale).replace(/^S:\s*/, `${t.spellSelf}, `);
}

/** MPMB's lifestyles ("comfortable", or "Comfortable" from its list) and the text key of each. */
const LIFESTYLES = {
  wretched: 'lifestyleWretched',
  squalid: 'lifestyleSqualid',
  poor: 'lifestylePoor',
  modest: 'lifestyleModest',
  comfortable: 'lifestyleComfortable',
  wealthy: 'lifestyleWealthy',
  aristocratic: 'lifestyleAristocratic',
} as const satisfies Record<string, keyof Texts>;

/** MPMB's coin abbreviations in a cost ("2 gp", "10 gp min.") and the page's own ("2 GM"). */
const COIN_SHORTS = {
  pp: 'coinPpShort',
  gp: 'coinGpShort',
  ep: 'coinEpShort',
  sp: 'coinSpShort',
  cp: 'coinCpShort',
} as const satisfies Record<string, keyof Texts>;

/**
 * A coin abbreviation as a word of its own: the "gp" in "2 gp" and "10 gp min.", not the one in "gpx".
 * Try it: https://regex101.com/?regex=%5Cb(pp%7Cgp%7Cep%7Csp%7Ccp)%5Cb&flags=gi&testString=10%20gp%20min.
 */
const COIN_SHORT = /\b(pp|gp|ep|sp|cp)\b/gi;

/**
 * The Coins card's lifestyle line in the page's language: MPMB's lifestyles and coin names translated
 * ("Lebensstil: bequem (2 GM pro Tag)"), anything else the player typed as it is.
 */
export function lifestyleText(name: string, cost: string, t: Texts): string {
  const key = LIFESTYLES[name.trim().toLowerCase() as keyof typeof LIFESTYLES];
  const shown = key ? t[key] : name;
  const costShown = cost.replace(COIN_SHORT, (coin) => t[COIN_SHORTS[coin.toLowerCase() as keyof typeof COIN_SHORTS]]);
  return cost ? fill(t.lifestyleCost, { name: shown, cost: costShown }) : fill(t.lifestyle, { name: shown });
}
