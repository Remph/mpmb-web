// Turns MPMB's creature list (vendor/mpmb/_variables/ListsCreatures.js) into the game master's area's own monster
// data (src/dm/monster.ts). Run once per upstream release by tools/make-creatures.ts; the app never runs MPMB's
// script for its monsters (DM view plan, 2026-11-29). test/creatures.test.ts fails when the file is out of date.
//
// MPMB keeps its creatures short for the companion pages: attacks as numbers (ability, dice, range), the rest as
// "actions", "traits" and "features" text where "[THIS]" stands for the creature, and bonus actions and reactions
// among the actions ("As a Bonus Action, ..."). This puts them into the boxes of a condensed stat block.
import vm from 'node:vm';
import { ABILITIES, averageOf, modifier, signed } from '../src/dm/monster.ts';
import type { Defence, Entry, Group, Monster } from '../src/dm/monster.ts';

/** What MPMB writes for an attack. damage: [count or save, die, type]; [1, "", "piercing"] is a flat 1. */
interface MpmbAttack {
  name: string;
  /** 1-based, in ABILITIES order. */
  ability: number;
  damage: [number | string, number | string, string];
  range: string;
  description?: string;
  /** False: the ability modifier isn't added to the damage. */
  abilitytodamage?: boolean;
  /** A save instead of an attack roll: DC 8 + proficiency + the ability's modifier. */
  dc?: boolean;
  /** Extra [to hit, damage]. */
  modifiers?: [number | string, number | string];
}

interface MpmbText {
  name: string;
  description: string;
}

interface MpmbCreature {
  name: string;
  nameThis?: string;
  source: [string, number][];
  /** 0 Gargantuan to 5 Tiny; a list when it can be either. */
  size: number | number[];
  type: string;
  subtype?: string;
  ac: number;
  hp: number;
  /** Hit dice: [count, die]. */
  hd: [number, number];
  speed: string;
  scores: number[];
  saves?: (number | string)[];
  skills?: Record<string, number>;
  resistances?: string;
  vulnerabilities?: string;
  /** Damage immunities, then "; " and condition immunities. */
  immunities?: string;
  senses?: string;
  passivePerception: number;
  languages?: string;
  challengeRating: string;
  proficiencyBonus: number;
  attacks?: MpmbAttack[];
  actions?: MpmbText[];
  traits?: MpmbText[];
  features?: MpmbText[];
  /** Only the initiative one is read: [{ type: "skill", field: "Init", mod: "Prof" }]. */
  addMod?: { type: string; field: string; mod: number | string }[];
}

const SIZES = ['Gargantuan', 'Huge', 'Large', 'Medium', 'Small', 'Tiny'];
/** The source MPMB names the SRD 5.2.1 by. Only creatures from it come with the app. */
const SRD = 'SRD24';
/** The save DC's base: 8 + proficiency + the ability's modifier. */
const DC_BASE = 8;

// "[THIS]", MPMB's stand-in for the creature's own name in a text. Doesn't match "[that]".
// Try it: https://regex101.com/?regex=%5C%5BTHIS%5C%5D&testString=The%20%5BTHIS%5D%20can%20fly.
const THIS = /\[THIS\]/g;
// The start of a bonus action's text, "As a Bonus Action" (any case). Doesn't match "As an action".
// Try it: https://regex101.com/?regex=%5EAs%20a%20Bonus%20Action&flags=i&testString=As%20a%20Bonus%20Action%2C%20the%20ape%20jumps
const BONUS = /^As a Bonus Action/i;
// The start of a reaction's text, "As a Reaction". Doesn't match "As an action".
// Try it: https://regex101.com/?regex=%5EAs%20a%20Reaction&flags=i&testString=As%20a%20Reaction%20when%20an%20attack%20hits
const REACTION = /^As a Reaction/i;
// A multiattack's name, "Multiattack". Doesn't match "Bite".
// Try it: https://regex101.com/?regex=%5EMultiattack&flags=i&testString=Multiattack
const MULTIATTACK = /^Multiattack/i;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** MPMB's text with the creature named: "The [THIS] can fly" -> "The wolf can fly". Lines lose their indent. */
const named = (creature: MpmbCreature, text: string): string =>
  text
    .replace(THIS, creature.nameThis ?? creature.name.toLowerCase())
    .split('\n')
    .map((line) => line.trim())
    .join('\n');

const sizeOf = (size: number | number[]): string =>
  (Array.isArray(size) ? size : [size]).map((s) => SIZES[s] ?? '').join(' or ');

/** "2d8+2": the hit dice with the Constitution modifier for each die, as stat blocks write them. */
function hitDice(creature: MpmbCreature): string {
  const [count, die] = creature.hd;
  const con = modifier(creature.scores[ABILITIES.indexOf('con')] ?? 0) * count;
  if (!con) return `${count}d${die}`;
  return `${count}d${die}${con < 0 ? '-' : '+'}${Math.abs(con)}`;
}

const numberOf = (value: number | string | undefined): number => (typeof value === 'number' ? value : 0);

/**
 * One attack as a line of the Actions box: "Melee (5 ft), +4 to hit. Hit: 5 (1d6+2) piercing damage." and MPMB's
 * short note after it (`note`). A save attack names its DC: "DC 13 Wis save". Without `outcome` only the range and
 * the to hit or DC are written, for a full text that states its own outcome.
 */
function attackText(creature: MpmbCreature, attack: MpmbAttack, note = true, outcome = true): string {
  const mod = modifier(creature.scores[attack.ability - 1] ?? 0);
  const [extraHit, extraDamage] = (attack.modifiers ?? []).map(numberOf);
  const parts: string[] = [];
  const [count, die, type] = attack.damage;
  if (attack.dc) {
    // MPMB adds the first of `modifiers` to the DC of a save attack, as it does to the to hit of the others.
    const dc = DC_BASE + creature.proficiencyBonus + mod + (extraHit ?? 0);
    parts.push(`${capital(attack.range)}, DC ${dc}${typeof count === 'string' && count ? ` ${count}` : ''}.`);
  } else {
    parts.push(`${capital(attack.range)}, ${signed(creature.proficiencyBonus + mod + (extraHit ?? 0))} to hit.`);
  }
  const hit = attack.dc ? 'Failure' : 'Hit';
  if (!outcome) return parts.join(' ');
  if (typeof count === 'number' && count > 0) {
    const bonus = (attack.abilitytodamage === false ? 0 : mod) + (extraDamage ?? 0);
    if (typeof die === 'number') {
      const dice = `${count}d${die}${bonus ? `${bonus < 0 ? '-' : '+'}${Math.abs(bonus)}` : ''}`;
      parts.push(`${hit}: ${averageOf(dice) ?? ''} (${dice}) ${type} damage.`);
    } else {
      parts.push(`${hit}: ${count + bonus} ${type} damage.`);
    }
  } else if (type) {
    // A save whose effect is a condition or a note ("Frightened", "Knowledge").
    parts.push(`Failure: ${type}.`);
  }
  if (note && attack.description) parts.push(`${named(creature, attack.description)}.`);
  return parts.join(' ');
}

function entry(creature: MpmbCreature, text: MpmbText): Entry {
  return { name: text.name, text: named(creature, text.description) };
}

// An action text that states its own result, so the attack's numbers would repeat it. MPMB puts the colon inside
// the emphasis or after it. Matches: "*Failure:* 7d6", "*Failure*: 4d8+4" and "Hit: 5 (1d6)". Rejects: "Failure to hit".
// Try it: https://regex101.com/?regex=%5C*%3F(%3F%3AFailure%7CHit)%5C*%3F%3A&testString=*Failure*%3A%204d8%2B4
const OWN_OUTCOME = /\*?(?:Failure|Hit)\*?:/;

/** Where an action's text says it belongs: "As a Bonus Action, ..." is a bonus action. */
const ACTION_KINDS: { test: RegExp; kind: 'bonus' | 'reactions' }[] = [
  { test: BONUS, kind: 'bonus' },
  { test: REACTION, kind: 'reactions' },
];
const kindOf = (text: string): 'actions' | 'bonus' | 'reactions' =>
  ACTION_KINDS.find((k) => k.test.test(text))?.kind ?? 'actions';

/** The boxes: traits; actions (multiattack, attacks, the rest); bonus actions and reactions found among the actions. */
function groupsOf(creature: MpmbCreature): Group[] {
  const actions = creature.actions ?? [];
  const attacks = creature.attacks ?? [];
  const attackNames = new Set(attacks.map((a) => a.name));
  // MPMB sometimes keeps an attack's full text among the traits (Giant Spider's Web, Giant Crab's Claw): it joins
  // the attack there too, so the block doesn't show it twice. An action of the same name comes first.
  const traitTexts = [...(creature.traits ?? []), ...(creature.features ?? [])];
  const byName = new Map([...traitTexts, ...actions].map((a) => [a.name, a]));

  const multiattacks = actions
    .filter((a) => MULTIATTACK.test(a.name))
    .map((a) => ({ kind: 'actions' as const, entry: entry(creature, a) }));
  // An action with an attack's name is that attack's full text: the attack's numbers come first, then the text.
  const attackEntries = attacks.map((attack) => {
    const same = byName.get(attack.name);
    // MPMB's short note is then left out: the full text says the same. A full text that already gives its own
    // outcome (Giant Ape's Boulder Toss: "... *Failure:* 7d6") keeps only the range and DC in front, or the block
    // says the outcome twice; the DC stays, as some texts don't state it (Iron Golem's Poison Breath).
    const full = same ? named(creature, same.description) : '';
    const numbers = attackText(creature, attack, !same, !OWN_OUTCOME.test(full));
    const text = [numbers, full].filter(Boolean).join(' ');
    return { kind: same ? kindOf(same.description) : ('actions' as const), entry: { name: attack.name, text } };
  });
  const rest = actions
    .filter((a) => !MULTIATTACK.test(a.name) && !attackNames.has(a.name))
    .map((a) => ({ kind: kindOf(a.description), entry: entry(creature, a) }));
  const all = [...multiattacks, ...attackEntries, ...rest];

  const traits = traitTexts.filter((t) => !attackNames.has(t.name)).map((t) => entry(creature, t));
  const traitGroups: Group[] = traits.length ? [{ kind: 'traits', entries: traits }] : [];
  const actionGroups = (['actions', 'bonus', 'reactions'] as const)
    .map((kind): Group => ({ kind, entries: all.filter((a) => a.kind === kind).map((a) => a.entry) }))
    .filter((group) => group.entries.length);
  return [...traitGroups, ...actionGroups];
}

function defencesOf(creature: MpmbCreature): Partial<Record<Defence, string>> {
  const [damage, conditions] = (creature.immunities ?? '').split(';').map((s) => s.trim());
  const defences: Partial<Record<Defence, string>> = {};
  if (creature.resistances) defences.resist = creature.resistances;
  if (damage) defences.immune = damage;
  if (creature.vulnerabilities) defences.vulnerable = creature.vulnerabilities;
  if (conditions) defences.never = conditions;
  return defences;
}

function notesOf(creature: MpmbCreature): string[] {
  const skills = Object.entries(creature.skills ?? {})
    .map(([skill, bonus]) => `${capital(skill)} ${signed(bonus)}`)
    .join(', ');
  const senses = [creature.senses, `Passive Perception ${creature.passivePerception}`].filter(Boolean).join(', ');
  return [skills, senses, creature.languages ?? ''].filter(Boolean);
}

/** MPMB's words for adding the proficiency bonus to initiative, and how often it is added. */
const PROF_TIMES: Record<string, number> = { Prof: 1, 'Prof*2': 2 };

/** Its initiative when it isn't the Dexterity modifier: some add their proficiency bonus (the wight, the elk). */
function initiativeOf(creature: MpmbCreature): number | null {
  const extra = (creature.addMod ?? []).find((m) => m.type === 'skill' && m.field === 'Init');
  if (!extra) return null;
  const dex = modifier(creature.scores[ABILITIES.indexOf('dex')] ?? 0);
  const times = PROF_TIMES[String(extra.mod)];
  return dex + (times === undefined ? numberOf(extra.mod) : times * creature.proficiencyBonus);
}

// A run of anything but lower-case letters and digits: " " in "giant elk", "-" stays one dash. Doesn't match "elk".
// Try it: https://regex101.com/?regex=%5B%5Ea-z0-9%5D%2B&flags=g&testString=giant%20elk
const NOT_SLUG = /[^a-z0-9]+/g;

/** A key of MPMB's list as part of an id: "giant elk" -> "giant-elk". */
const slug = (key: string): string => key.toLowerCase().replace(NOT_SLUG, '-');

export function toMonster(key: string, creature: MpmbCreature): Monster {
  return {
    id: `srd:${slug(key)}`,
    source: 'srd',
    name: creature.name,
    kind: `${sizeOf(creature.size)} ${creature.type}${creature.subtype ? ` (${creature.subtype})` : ''}`,
    cr: creature.challengeRating,
    ac: creature.ac,
    hp: creature.hp,
    hpDice: hitDice(creature),
    speed: creature.speed,
    initiative: initiativeOf(creature),
    scores: [...creature.scores],
    saves: ABILITIES.map((_, i) => {
      const save = creature.saves?.[i];
      return typeof save === 'number' ? save : null;
    }),
    defences: defencesOf(creature),
    notes: notesOf(creature),
    groups: groupsOf(creature),
  };
}

/** Every SRD creature of MPMB's list, sorted by name. `source`: the text of ListsCreatures.js. */
export function convertCreatures(source: string): Monster[] {
  // MPMB's lists read a few of the sheet's globals; the Colorful sheet is "not Printer Friendly".
  const context: Record<string, unknown> = { typePF: false };
  vm.createContext(context);
  vm.runInContext(`${source}\n;this.list = Base_CreatureList;`, context);
  const list = context['list'] as Record<string, MpmbCreature>;
  return Object.entries(list)
    .filter(([, creature]) => creature.source.some(([book]) => book === SRD))
    .map(([key, creature]) => toMonster(key, creature))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}
