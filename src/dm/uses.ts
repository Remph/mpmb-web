// Limited uses, read from the stat block's own words: "(2/Day)", "(Recharge 5–6)", the spells of "1/Day Each" and the
// legendary actions. Nothing is typed in for them, so a pasted monster and an imported one have their dots too. How many
// are used belongs to the creature in the fight (Combatant.used), by the key made here: from the ability's name, not
// its place, so a monster changed during its fight keeps its dots.
import type { Entry, Group } from './monster.ts';

export interface Uses {
  /** Under which the creature counts them (Combatant.used). */
  key: string;
  /** The ability without its bracket: "Acid Breath". */
  name: string;
  total: number;
  /** Used before anyone used one: the one more that a creature has only in its lair. A tap adds it. */
  start: number;
  /** The lowest roll of a d6 that gives it back; null when nothing is rolled for it. */
  recharge: number | null;
}

/** A spell in a list: its name as written, and its own uses (null: the line's uses are shared, or it is no name). */
export interface ListedSpell {
  text: string;
  uses: Uses | null;
}

/** "- **1/Day Each:** Scrying, Sending" in its parts. */
export interface SpellList {
  /** Up to the first spell, as written: "- **1/Day Each:** ". */
  lead: string;
  /** The uses of the whole line, when it doesn't say that each spell has its own. */
  shared: Uses | null;
  spells: ListedSpell[];
}

/** The key of the legendary actions a round: one count for the whole box, back on the creature's turn. */
export const LEGENDARY = 'legendary';

/** More dots than this say nothing at a glance (and a broken file could ask for a million): the text alone then. */
const MAX_DOTS = 12;
const D6 = 6;

/**
 * Uses a day in a name's bracket, also German and after another remark. Groups: how many, and what follows in the
 * bracket.
 * Matches "(3/Day, or 4/Day in Lair)", "(2/Tag)" and "(Bat Form Only; 1/Day)"; doesn't match "(Costs 2 Actions)".
 * Try it: https://regex101.com/?regex=%5C%28%28%3F%3A%5B%5E%28%29%5D*%5B%2C%3B%5D%5Cs*%29%3F%3F%28%5Cd%2B%29%5Cs*%5C%2F%5Cs*%28%3F%3Aday%7Ctag%29%28%3F%21%5Cp%7BL%7D%29%28%5B%5E%28%29%5D*%29&flags=iu&testString=Legendary%20Resistance%20%283%2FDay%2C%20or%204%2FDay%20in%20Lair%29
 */
const DAILY = /\((?:[^()]*[,;]\s*)??(\d+)\s*\/\s*(?:day|tag)(?!\p{L})([^()]*)/iu;

/**
 * How many it has in its lair, in what follows. Its group is the number.
 * Matches "4/Day in Lair" and "4/Tag im Hort"; doesn't match "4/Day".
 * Try it: https://regex101.com/?regex=%28%3F%3C%21%5Cd%29%28%5Cd%2B%29%5Cs*%5C%2F%5Cs*%28%3F%3Aday%7Ctag%29%20%28%3F%3Ain%7Cim%29%20%28%3F%3Aits%20%29%3F%28%3F%3Alair%7Chort%29&flags=iu&testString=or%204%2FDay%20in%20Lair
 */
const IN_LAIR = /(?<!\d)(\d+)\s*\/\s*(?:day|tag) (?:in|im) (?:its )?(?:lair|hort)/iu;

/**
 * An ability that comes back on a d6. Its group is the lowest roll that does it.
 * Matches "(Recharge 5–6)", "(Aufladung 5-6)" and "(Bat Form Only; Recharge 6)"; doesn't match "(Recharge after a
 * Short Rest)".
 * Try it: https://regex101.com/?regex=%5C%28%28%3F%3A%5B%5E%28%29%5D*%5B%2C%3B%5D%5Cs*%29%3F%3F%28%3F%3Arecharge%7C%28%3F%3Awieder%29%3Faufladung%29%5Cs%2B%28%5B2-6%5D%29%28%3F%21%5Cd%29&flags=iu&testString=Acid%20Breath%20%28Recharge%205%E2%80%936%29
 */
const RECHARGE = /\((?:[^()]*[,;]\s*)??(?:recharge|(?:wieder)?aufladung)\s+([2-6])(?!\d)/iu;

/**
 * An ability that comes back with a rest: one use.
 * Matches "(Recharge after a Short or Long Rest)" and "(Aufladung nach einer langen Rast)"; doesn't match
 * "(Recharge 5–6)".
 * Try it: https://regex101.com/?regex=%5C%28%28%3F%3A%5B%5E%28%29%5D*%5B%2C%3B%5D%5Cs*%29%3F%3F%28%3F%3Arecharges%3F%20after%7C%28%3F%3Awieder%29%3Faufladung%20nach%29%28%3F%21%5Cp%7BL%7D%29&flags=iu&testString=Phantasms%20%28Recharge%20after%20a%20Short%20or%20Long%20Rest%29
 */
const RESTED = /\((?:[^()]*[,;]\s*)??(?:recharges? after|(?:wieder)?aufladung nach)(?!\p{L})/iu;

/**
 * A line of spells with uses a day. Groups: the bold or italic marks round its start, how many, "Each" (or German
 * "jeweils", "je"), the spells. The marks are matched as a pair, so the first spell keeps its own.
 * Matches "- **1/Day Each:** Scrying, Sending", "**2/Day Each**: Fly", "3/day each: *dream*"; doesn't match
 * "- **At Will:** Light".
 * Try it: https://regex101.com/?regex=%5E%5B%5Cs*%E2%80%A2%E2%80%93-%5D*%3F%28%5C*%7B0%2C3%7D%29%28%5Cd%2B%29%5Cs*%5C%2F%5Cs*%28%3F%3Aday%7Ctag%29%28%5Cs%2B%28%3F%3Aeach%7Cjeweils%7Cje%29%29%3F%28%3F%3A%5C1%5Cs*%3A%7C%5Cs*%3A%5C1%29%5Cs*%28%5C**%5B%5E%5Cs*%5D.*%29%24&flags=iu&testString=-%20**1%2FDay%20Each%3A**%20Scrying%2C%20Sending
 */
const LIST =
  /^[\s*•–-]*?(\*{0,3})(\d+)\s*\/\s*(?:day|tag)(\s+(?:each|jeweils|je))?(?:\1\s*:|\s*:\1)\s*(\**[^\s*].*)$/iu;

/**
 * The spells of such a line, cut at the commas outside brackets.
 * Matches "Fly" and " Animal Shapes (level 9, two targets)" in "Fly, Animal Shapes (level 9, two targets)".
 * Try it: https://regex101.com/?regex=%28%3F%3A%5C%28%5B%5E%28%29%5D*%5C%29%7C%5B%5E%2C%3B%5D%29%2B&flags=g&testString=Fly%2C%20Animal%20Shapes%20%28level%209%2C%20two%20targets%29
 */
const SPELLS = /(?:\([^()]*\)|[^,;])+/g;

/**
 * The marks of bold and italic words: "*" in "*dream*".
 * Try it: https://regex101.com/?regex=%5C*&flags=g&testString=*dream*
 */
const STARS = /\*/g;

/** A full stop at the end of a pasted list: "." in "dream.". Try it: https://regex101.com/?regex=%5C.%24&testString=dream. */
const LAST_DOT = /\.$/;

const fits = (total: number): boolean => Number.isInteger(total) && total >= 1 && total <= MAX_DOTS;

/** The words before the bracket: "Acid Breath" of "Acid Breath (Recharge 5–6)". */
const plainName = (name: string): string => (name.split('(')[0] ?? '').trim() || name;

/** The box an ability stands in. */
type Box = Pick<Group, 'kind' | 'title'>;

/** A box of the monster's own is told by its title: "Phase One" and "Phase Two" can both have a "Nova (1/Day)". */
const keyOf = ({ kind, title }: Box, ...names: string[]): string =>
  [kind, ...(kind === 'other' && title ? [title] : []), ...names].join(':').toLowerCase();

/** An ability's uses, from the bracket in its name; null when it can be used at will (or the number makes no sense). */
export function usesOf(box: Box, entry: Entry): Uses | null {
  const name = plainName(entry.name);
  const uses = { key: keyOf(box, name), name, start: 0, recharge: null };
  const recharge = RECHARGE.exec(entry.name);
  if (recharge) return { ...uses, total: 1, recharge: Number(recharge[1]) };
  if (RESTED.test(entry.name)) return { ...uses, total: 1 };
  const daily = DAILY.exec(entry.name);
  if (!daily) return null;
  const total = Number(daily[1]);
  if (!fits(total)) return null;
  const inLair = Number(IN_LAIR.exec(daily[2] ?? '')?.[1] ?? total);
  return inLair > total && fits(inLair) ? { ...uses, total: inLair, start: inLair - total } : { ...uses, total };
}

/**
 * One line of an ability's text as a list of spells with uses, or null when it isn't one. An ability with uses in its
 * own name has them there: "Fog Cloud (1/Day)" lists "1/Day Each: Fog Cloud" once more.
 */
export function listUses(box: Box, entry: Entry, line: string): SpellList | null {
  const match = LIST.exec(line);
  const total = Number(match?.[2]);
  if (!match || !fits(total) || usesOf(box, entry)) return null;
  const spells = match[4] ?? '';
  // Without their marks: a pair round several spells would be cut in two.
  const texts = [...spells.replace(STARS, '').matchAll(SPELLS)].map((m) => m[0].trim()).filter(Boolean);
  const own = Boolean(match[3]) || texts.length === 1;
  const ability = plainName(entry.name);
  const usesFor = (name: string): Uses => ({
    key: keyOf(box, ability, name),
    name,
    total,
    start: 0,
    recharge: null,
  });
  return {
    lead: line.slice(0, line.length - spells.length),
    shared: own ? null : usesFor(`${total}/day`),
    spells: texts.map((text) => ({ text, uses: own ? usesFor(text.replace(LAST_DOT, '')) : null })),
  };
}

/** The legendary actions a round; `name` is what the dots are called. */
export const legendaryUses = (group: Group, name: string): Uses | null =>
  group.kind === 'legendary' && group.uses !== undefined && fits(group.uses)
    ? { key: LEGENDARY, name, total: group.uses, start: 0, recharge: null }
    : null;

/** How many are used, by a creature's own count: never more than there are, also after the block was changed. */
export const usedOf = (used: Readonly<Record<string, number>>, uses: Uses): number =>
  Math.min(uses.total, Math.max(0, used[uses.key] ?? uses.start));

/** The d6 for an ability that recharges; `random` is a stand-in in tests. */
export const rollD6 = (random: () => number = Math.random): number => Math.floor(random() * D6) + 1;

/** "5–6" or "6": what the d6 has to show. */
export const rechargeText = (from: number): string => (from < D6 ? `${from}–${D6}` : String(D6));
