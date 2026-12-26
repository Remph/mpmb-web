// A monster as the game master's area keeps it: the app's own plain data, never one of MPMB's scripts. The
// SRD monsters that come with the app are made once from the SRD's stat blocks, by tools/make-srd-monsters.ts; the
// game master's own monsters are typed or pasted in. Everything a stat block shows is here as text, so a
// pasted monster and a bundled one are drawn by the same code (StatBlock.svelte, marks.ts).

/** The six abilities in the sheet's order. */
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];

/**
 * The boxes of a condensed stat block (one box per kind of action, like a cheat sheet), in the order they are drawn.
 * `other` is a heading of the monster's own ("Mill Sprites"); its title is kept as typed.
 */
export const GROUP_KINDS = ['traits', 'actions', 'bonus', 'reactions', 'legendary', 'lair', 'other'] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];

/** One line of a box: "Bite." and what it does. */
export interface Entry {
  name: string;
  text: string;
}

export interface Group {
  kind: GroupKind;
  /** The heading as written, for `other` only. */
  title?: string;
  /** Legendary actions a round ("Legendary Actions (3)"). */
  uses?: number;
  entries: Entry[];
}

/** The lines under the saves: what hurts the monster less, more or not at all. */
export const DEFENCES = ['resist', 'immune', 'vulnerable', 'never'] as const;
export type Defence = (typeof DEFENCES)[number];

export interface Monster {
  /** "srd:wolf" for one that comes with the app; "own:" and a random id for the game master's own. */
  id: string;
  source: 'srd' | 'own';
  name: string;
  /** Size, type and tags, as written: "Small Fey (Goblinoid)". */
  kind: string;
  /** Challenge rating as written: "1/4", "9". Empty when unknown. */
  cr: string;
  ac: number | null;
  /** Hit points: the average, and the dice they come from ("2d8+2"), each when known. */
  hp: number | null;
  hpDice: string;
  /** As written: "40 ft, Climb 30 ft". */
  speed: string;
  /** The initiative modifier; null: the Dexterity modifier. */
  initiative: number | null;
  /** Ability scores in ABILITIES order; null where unknown. */
  scores: (number | null)[];
  /** Saving throw bonuses in ABILITIES order; null: the ability modifier (not proficient). */
  saves: (number | null)[];
  defences: Partial<Record<Defence, string>>;
  /** The muted line at the end: skills, senses, languages, as written. */
  notes: string[];
  groups: Group[];
  /** What it turns into in a fight, one after another; only the game master's own monsters have any (phases.ts). */
  phases?: Phase[];
}

/** What a stat block says, without whose it is: what is typed, pasted and drawn. */
export type MonsterData = Omit<Monster, 'id' | 'source' | 'phases'>;

/** A stat block a monster changes to during a fight: its second phase is the first of these. */
export interface Phase {
  id: string;
  /** "The Bell Cracks", or empty. */
  name: string;
  /** The hit points it starts with: as they are, the block's own in full, or a number. */
  hp: 'stay' | 'full' | number;
  block: MonsterData;
}

/** "+3", "−1" with a real minus, as the sheet writes modifiers (one helper for the whole app). */
export { signed } from '../signed.ts';

/** The score whose modifier is +0, and how many points each step of the modifier takes. */
const AVERAGE_SCORE = 10;
const POINTS_PER_STEP = 2;

/** The modifier of an ability score: 15 gives +2, 8 gives −1. */
export const modifier = (score: number): number => Math.floor((score - AVERAGE_SCORE) / POINTS_PER_STEP);

/** An ability's modifier, or null when the score is unknown. */
export function abilityMod(monster: Monster, index: number): number | null {
  const score = monster.scores[index];
  return typeof score === 'number' ? modifier(score) : null;
}

/** An ability's saving throw: the save the monster is proficient in, else its modifier. */
export function saveOf(monster: Monster, index: number): number | null {
  return monster.saves[index] ?? abilityMod(monster, index);
}

/** Its initiative modifier: as written, else the Dexterity modifier. */
export function initiativeOf(monster: Monster): number | null {
  return monster.initiative ?? abilityMod(monster, ABILITIES.indexOf('dex'));
}

/**
 * Dice like "2d8+4", "1d6 + 2", "3d6", "d4", "2d10−1" (a typed minus too) and the German "2W6". Groups: count, die,
 * sign, bonus.
 * Try it: https://regex101.com/?regex=%5E(%5Cd*)d(%5Cd%2B)(%3F%3A%5Cs*(%5B%2B%5Cu2212-%5D)%5Cs*(%5Cd%2B))%3F%24&testString=2d8%20%2B%204
 */
const DICE = /^(\d*)[dw](\d+)(?:\s*([+−-])\s*(\d+))?$/i;

/** "2d8+4" in its numbers; null when it isn't dice. */
function diceIn(dice: string): { count: number; die: number; bonus: number } | null {
  const match = DICE.exec(dice.trim());
  if (!match) return null;
  const count = match[1] ? Number(match[1]) : 1;
  const die = Number(match[2]);
  if (!count || !die) return null;
  return { count, die, bonus: match[4] ? Number(match[4]) * (match[3] === '+' ? 1 : -1) : 0 };
}

/** The average of dice, rounded down as stat blocks do: "2d8+4" gives 13. Null when it isn't dice. */
export function averageOf(dice: string): number | null {
  const parts = diceIn(dice);
  if (!parts) return null;
  // A die's average is (1 + sides) / 2: a d8 averages 4.5.
  const HALF = 2;
  return Math.floor((parts.count * (parts.die + 1)) / HALF) + parts.bonus;
}

/** A whole number from 1 to `sides`. */
export const rollDie = (sides: number): number => Math.floor(Math.random() * sides) + 1;

/** No monster has more dice; a typing mistake ("99999999d8") would keep the page busy for seconds. */
const MOST_DICE = 1000;

/** Hit points rolled from a stat block's dice, at least 1. Null when it has none that can be rolled. */
export function rolledHp(dice: string, roll: (sides: number) => number = rollDie): number | null {
  const parts = diceIn(dice);
  if (!parts || parts.count > MOST_DICE) return null;
  const sum = Array.from({ length: parts.count }, () => roll(parts.die)).reduce((a, b) => a + b, 0);
  return Math.max(1, sum + parts.bonus);
}

/**
 * The German die letter: "4W8" is "4d8".
 * Matches "W" in "4W8+4"; doesn't match anything in "4d8+4".
 * Try it: https://regex101.com/?regex=w&flags=i&testString=4W8%2B4
 */
const GERMAN_DIE = /w/i;

/** Dice as the app writes them: "4W8+4" becomes "4d8+4". */
export const plainDice = (dice: string): string => dice.replace(GERMAN_DIE, 'd');

/** The order challenge ratings sort in: "1/8" before "1/4" before "1"; unknown ones last. */
export function crValue(cr: string): number {
  const [top, bottom] = cr.split('/');
  const value = bottom === undefined ? Number(top) : Number(top) / Number(bottom);
  return Number.isFinite(value) && cr.trim() !== '' ? value : Number.POSITIVE_INFINITY;
}

// A tag in brackets: "(Goblinoid)" in "Small Fey (Goblinoid)". Doesn't match "Small Fey".
// Try it: https://regex101.com/?regex=%5C(.*%3F%5C)&testString=Small%20Fey%20(Goblinoid)
const TAG = /\(.*?\)/g;
// A run of spaces between words: " " in "Small Fey". Doesn't match "Fey".
// Try it: https://regex101.com/?regex=%5Cs%2B&testString=Small%20Fey
const SPACES = /\s+/;

/** The creature type in a kind: "Small Fey (Goblinoid)" gives "Fey", "Medium Swarm of Tiny Beasts" "Swarm". */
export function typeOf(kind: string): string {
  const words = kind.replace(TAG, '').trim().split(SPACES);
  // The size comes first ("Small", or "Small or Medium"); the type is the word after it.
  const sizes = new Set(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan', 'or']);
  return words.find((word) => !sizes.has(word.toLowerCase())) ?? '';
}
