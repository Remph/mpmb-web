// What an attack's damage roll is made of. MPMB's Damage box holds only the weapon's own dice and bonus ("2d6+7").
// Everything else stands as words in the attack's description ("+2d6 Fire damage while ablaze", "Versatile (1d10)",
// "1 or 2 on damage die are 3"), or only in a feat's text. This reads those words, so the roll card can offer them as
// switches. Text it can't read stays what it was: words under the attack.
import { averageOf, parseFormula } from '../dice/dice.ts';
import type { Formula } from '../dice/dice.ts';
import type { FieldViews } from '../worker/views.ts';
import type { DamageAsk } from './dice.svelte.ts';
import { damageWithoutEffects } from './effects.ts';
import type { Effect } from './effects.ts';
import { isOn, rows, valueOf } from './read.ts';

/** One thing that adds to an attack's damage. */
export interface ExtraDamage {
  /** Tells the attack's extras apart. */
  key: string;
  formula: Formula;
  /** "Fire", or "" for the weapon's own type. */
  type: string;
  /** What the switch says after the dice: "Fire while ablaze", "vs Dragons"; "" when the text names neither. */
  label: string;
  /** Whether it counts until the player says otherwise: only what comes with every hit. */
  on: boolean;
}

export interface AttackExtras {
  /** The weapon's name: the switches are remembered for it. */
  weapon: string;
  list: ExtraDamage[];
  /** A damage die that shows 1 or 2 counts as 3 (Great Weapon Fighting), for some weapons only in two hands. */
  lowDice: 'always' | 'two-handed' | null;
  /** A versatile weapon's dice in two hands ("1d10"). */
  twoHanded: Formula | null;
}

/** What this needs of an attack; a companion's has the same. */
interface AttackText {
  name: string;
  damage: string;
  damageType: string;
  description: string;
}

// ---- the words under an attack ------------------------------------------------------------

// The words before the dice, the dice, their type if named, and the words after "damage": "+2d6 Fire damage while ablaze",
// "Giants: +2d6 damage, DC 15 Str save or Prone", "+1d6 Necrotic dmg". Not "Sneak Attack 3d6" (below) nor "2d8 damage".
// Try it: https://regex101.com/?regex=%5E%28.*%3F%29%5C%2B%5Cs%3F%28%5Cd*d%5Cd%2B%28%3F%3A%5B%2B-%5D%5Cd%2B%29%3F%29%5Cs%28%3F%3A%28%5BA-Z.%2F%5D%2B%29%5Cs%29%3F%28%3F%3Adamage%7Cdmg%29%5Cb%28.*%29%24&flags=i&testString=%2B2d6%20Fire%20damage%20while%20ablaze
const EXTRA = /^(.*?)\+\s?(\d*d\d+(?:[+-]\d+)?)\s(?:([A-Z./]+)\s)?(?:damage|dmg)\b(.*)$/i;
/** The same as players type it, with a damage type and no "damage": "+2d6 piercing". */
const EXTRA_TYPED =
  /^(.*?)\+\s?(\d*d\d+(?:[+-]\d+)?)\s(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b(.*)$/i;
/** MPMB's words for a rogue: "Sneak Attack 3d6". */
const SNEAK_ATTACK = /^(Sneak Attack) (\d+d\d+)$/i;
/** Words that make the damage depend on something: "vs Dragons", "to Undead", "while ablaze", "in melee". */
const CONDITION = /^,?\s*((?:1\/|(?:vs|to|against|while|when|if|per|on|once|during|with|in)\b)[^,;(&]*)/i;
/** The same before the dice: "1/turn +1d8", "On crit, +3d6". A weapon's properties ("Reach, +1d6") are none. */
const CONDITION_BEFORE = /^(?:1\/|(?:vs|against|while|when|if|on|once|as|after|during|per)\b)|\bcharges?\b/i;
const EVERY_HIT = /^on (?:a )?hit$/i;
/** Words between a condition and its dice: "1 charge for", "DC 15 Con save or", "Fiends take an extra". */
const JOINING = /(?:[\s,:&]|\b(?:for|or|and|the target|target|it|deals?|does|takes?|an|extra|additional)\b)+$/i;
/** Before the dice, these start something new: what stands before them says nothing about the dice. */
const NEW_START = /(?:,|&|\band)\s*$/i;
const PROPERTY = /^(?:ammunition|finesse|heavy|light|loading|magic|reach|two-handed|versatile)\b/i;

/** "Giants:" -> "Giants", "On crit," -> "On crit", "Fiends/Undead " -> "Fiends/Undead", "On hit:" and "Reach," -> "". */
function conditionBefore(before: string): string {
  const colon = before.indexOf(':');
  const head = before.slice(0, Math.max(0, colon)).trim();
  if (head && !EVERY_HIT.test(head)) return head;
  const rest = before.slice(colon + 1);
  const words = rest.replace(JOINING, '').trim();
  if (EVERY_HIT.test(words)) return '';
  if (CONDITION_BEFORE.test(words)) return words;
  // Right before the dice, without a comma: who or what they are for ("Fiends/Undead +2d6", "DC 15 Con save or +2d6").
  const last = NEW_START.test(rest) ? '' : (words.split(',').at(-1) ?? '').trim();
  return PROPERTY.test(last) || EVERY_HIT.test(last) ? '' : last;
}

/** " while ablaze" -> "while ablaze", ", DC 15 Str save or Prone" -> "": what follows a hit is no condition for it. */
function conditionAfter(after: string): string {
  const words = CONDITION.exec(after)?.[1]?.trim() ?? '';
  return EVERY_HIT.test(words) ? '' : words;
}

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

function readExtra(part: string, key: string): ExtraDamage | null {
  const sneak = SNEAK_ATTACK.exec(part);
  const sneakDice = parseFormula(sneak?.[2] ?? '');
  if (sneak?.[1] && sneakDice) return { key, formula: sneakDice, type: '', label: sneak[1], on: false };
  const [, before = '', dice = '', typeText = '', after = ''] = EXTRA.exec(part) ?? EXTRA_TYPED.exec(part) ?? [];
  const formula = parseFormula(dice);
  // "1d8 Piercing damage + 2d6 Fire damage" says what the Damage box holds already ("1d8+2d6").
  if (!formula || /\dd\d/i.test(before)) return null;
  const type = capital(typeText);
  const first = conditionBefore(before);
  const then = conditionAfter(after);
  // A staff's "Lightning: +2d6 Lightning damage" needs its word only once.
  const named = first.toLowerCase() === type.toLowerCase() ? '' : type;
  const label = first ? [first, named].filter(Boolean).join(': ') : [type, then].filter(Boolean).join(' ');
  return { key, formula, type, label, on: !first && !then };
}

// ---- feats ------------------------------------------------------------------------------------

/** The feat whose text on the sheet matches, by its name without a choice ("[Constitution]"); null without one. */
function featThatSays(fields: FieldViews, words: RegExp): string | null {
  const row = rows(fields, 'Feat Description ').find((n) => words.test(valueOf(fields, `Feat Description ${n}`)));
  return row === undefined ? null : valueOf(fields, `Feat Name ${row}`).replace(/\s*\[.*$/, '');
}

const proficiencyBonus = (fields: FieldViews): number => Number(valueOf(fields, 'Proficiency Bonus')) || 0;

/** "Great Big Axes" -> "GBA". */
const initials = (name: string): string => name.replaceAll(/\B\w|\W/g, '');
/** One or two letters stand in many a weapon's name by chance. */
const SHORTEST_INITIALS = 3;

/**
 * A feat that adds the Proficiency Bonus to the damage of Heavy weapons. MPMB counts it only for a weapon whose name
 * says so (the feat's name, its initials or "Power Attack"), and then it is in the damage already.
 */
function heavyWeaponFeat(attack: AttackText, { fields, row, effects = [] }: OnSheet): ExtraDamage | null {
  if (!/\bheavy\b/i.test(attack.description)) return null;
  const feat = featThatSays(fields, /Proficiency Bonus to the damage [^.]*\bHeavy\b/);
  const bonus = proficiencyBonus(fields);
  if (!feat || !bonus) return null;
  const short = initials(feat);
  const names = [feat, 'power attack', ...(short.length >= SHORTEST_INITIALS ? [short] : [])];
  if (names.some((name) => attack.name.toLowerCase().includes(name.toLowerCase()))) return null;
  // Players typed it into the row's damage bonus while the app didn't add it: off then, or it would count twice. The
  // app's effects add to the same box ("4+2"): one that happens to be as big (a rage) is not the feat's.
  const typed = damageWithoutEffects(fields, row, effects);
  const counted = /prof/i.test(typed) || typed.split('+').some((part) => Number(part) === bonus);
  return { key: 'feat', formula: { groups: [], bonus }, type: '', label: feat, on: !counted };
}

export interface DamageReduction {
  amount: number;
  /** The feat it comes from. */
  feat: string;
}

/** A feat that takes the Proficiency Bonus off the damage of attacks while heavy armour is worn, or null. */
export function readDamageReduction(fields: FieldViews): DamageReduction | null {
  if (!isOn(fields, 'Heavy Armor')) return null;
  const feat = featThatSays(
    fields,
    /\bHeavy armor\b.*Bludgeoning, Piercing, and Slashing damage[^.]* reduced by [^.]*Proficiency Bonus/i,
  );
  const amount = proficiencyBonus(fields);
  return feat && amount ? { amount, feat } : null;
}

// ---- an attack ----------------------------------------------------------------------------------

/** What a character's attack has beyond its words: the sheet, for the feats, and its row there. */
interface OnSheet {
  fields: FieldViews;
  row: number;
  /** The character's effects: those that are on may add to the row's damage bonus. */
  effects?: readonly Effect[];
}

function readExtras(attack: AttackText, formula: Formula, sheet?: OnSheet): AttackExtras | undefined {
  const parts = attack.description.split(';').map((part) => part.trim());
  const feat = sheet ? heavyWeaponFeat(attack, sheet) : null;
  const list = [...parts.map((part, i) => readExtra(part, `${i} ${part}`)), feat].filter((extra) => extra !== null);
  // "Versatile (1d10)", from add-ons also "Versatile (d10)".
  const versatile = parseFormula(/\bversatile \((\d*d\d+)\)/i.exec(attack.description)?.[1] ?? '');
  // A monk's own die can be as big as the weapon's in two hands: then there is nothing to switch.
  const [own] = formula.groups;
  const twoHanded =
    versatile && own && averageOf(versatile) > averageOf({ groups: [own], bonus: 0 }) ? versatile : null;
  const low = /\b1 or 2 on damage die are 3( when two-handed)?/i.exec(attack.description);
  // Without two hands to switch to, the box holds their die already ("1d10" typed for a longsword): each roll counts.
  const lowDice = low ? (low[1] && twoHanded ? 'two-handed' : 'always') : null;
  if (!list.length && !twoHanded && !lowDice) return undefined;
  return { weapon: attack.name, list, lowDice, twoHanded };
}

/** A piece of the Damage box: its text, and what the dice card rolls for it (null: "Special", nothing to roll). */
export interface DamagePart {
  text: string;
  ask: DamageAsk | null;
}

/**
 * An attack's damage for the dice. Mostly one part; a cantrip that also hurts a second creature has two, "2d8/2d8+4",
 * each its own roll. A box without any dice stays whole, as text.
 */
export function readDamage(attack: AttackText, sheet?: OnSheet): DamagePart[] {
  if (!attack.damage) return [];
  // "2d10/charge" is one roll with a word behind it.
  const texts = /\/\s*[a-z]+$/i.test(attack.damage) ? [attack.damage] : attack.damage.split('/');
  const parts = texts.map((text): DamagePart => {
    const formula = parseFormula(text.replace(/\/\s*[a-z]+$/i, ''));
    if (!formula) return { text: text.trim(), ask: null };
    const extras = readExtras(attack, formula, sheet);
    return { text: text.trim(), ask: { name: attack.name, formula, type: attack.damageType, extras } };
  });
  return parts.some((part) => part.ask) ? parts : [{ text: attack.damage, ask: null }];
}
