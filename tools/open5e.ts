// Turns the SRD 5.2 creatures as the Open5e project keeps them (open5e-api, data/v2/wizards-of-the-coast/srd-2024/)
// into the game master's area's own monster data (src/dm/monster.ts): all 331 monsters and animals of the SRD, where
// MPMB's creature list has only the 121 its companion pages need (M19 plan, PR 1.2).
//
// Only the SRD's own content is taken (CC-BY-4.0, by Wizards of the Coast; Open5e's licence leaves it under the SRD's
// licence): names, numbers and the stat block texts. tools/make-srd-monsters.ts downloads the four files from a pinned
// commit and writes src/dm/data/srd-creatures.json; nothing of Open5e's is kept in this repo.
//
// What Open5e loses, put back here: every Tiny creature is listed as "small" (a d4 hit die says Tiny, as it does for
// every SRD creature) and the "Hit:" before an attack's damage. Not in the data at all, so not shown: Legendary Action
// uses, gear, and a monster's tags.
import { DEFENCES, modifier } from '../src/dm/monster.ts';
import type { Defence, Entry, Group, Monster } from '../src/dm/monster.ts';

/** One row of an Open5e data file: its key and its fields. */
export interface Row<F> {
  pk: string;
  fields: F;
}

export interface Open5eCreature {
  name: string;
  size: string;
  type: string;
  subcategory: string | null;
  alignment: string;
  armor_class: number;
  armor_detail: string | null;
  hit_points: number;
  hit_dice: string;
  challenge_rating: string;
  initiative_bonus: number | null;
  walk: number | null;
  burrow: number | null;
  climb: number | null;
  fly: number | null;
  swim: number | null;
  hover: boolean;
  passive_perception: number;
  darkvision_range: number | null;
  blindsight_range: number | null;
  tremorsense_range: number | null;
  truesight_range: number | null;
  languages_desc: string;
  damage_resistances_display: string;
  damage_immunities_display: string;
  damage_vulnerabilities_display: string;
  condition_immunities_display: string;
  [key: string]: unknown;
}

export interface Open5eAction {
  parent: string;
  name: string;
  desc: string;
  action_type: 'ACTION' | 'BONUS_ACTION' | 'REACTION' | 'LEGENDARY_ACTION';
  order_in_statblock: number | null;
  uses_type: 'RECHARGE_ON_ROLL' | 'RECHARGE' | 'PER_DAY' | null;
  uses_param: number | null;
  legendary_action_cost?: number | null;
}

export interface Open5eTrait {
  parent: string;
  name: string;
  desc: string;
}

export interface Open5eData {
  creatures: Row<Open5eCreature>[];
  actions: Row<Open5eAction>[];
  traits: Row<Open5eTrait>[];
}

const KEY_PREFIX = 'srd-2024_';

/**
 * Open5e's mistakes in the numbers, corrected from the SRD 5.2.1 (and MPMB's list agrees). test/srd-monsters.test.ts
 * looks for more: scores outside 1 to 30, hit points that don't match their dice.
 */
const CORRECTIONS: Record<string, Partial<Open5eCreature>> = {
  // Con 0 and Cha −3 (the modifier in the score's place), and a Constitution save of 30.
  'srd-2024_octopus': {
    ability_score_constitution: 11,
    ability_score_charisma: 4,
    saving_throw_constitution: 0,
    saving_throw_charisma: -3,
  },
};
const ABILITY_NAMES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
const SKILLS = [
  'acrobatics',
  'animal_handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight_of_hand',
  'stealth',
  'survival',
];

/** The SRD's size by the hit die: every SRD creature's hit die follows its size. */
const SIZE_BY_DIE: Record<string, string> = {
  '4': 'Tiny',
  '6': 'Small',
  '8': 'Medium',
  '10': 'Large',
  '12': 'Huge',
  '20': 'Gargantuan',
};

/**
 * The die of hit dice: "3d6", "20d10 + 40". Group: the die.
 * Matches "20d10 + 40" (10); doesn't match "40".
 * Try it: https://regex101.com/?regex=%5Cd%2Bd(%5Cd%2B)&testString=20d10%20%2B%2040
 */
const HIT_DIE = /\d+d(\d+)/;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const signedPlain = (n: number): string => (n < 0 ? `-${-n}` : `+${n}`);
const numberField = (fields: Open5eCreature, key: string): number | null => {
  const value = fields[key];
  return typeof value === 'number' ? value : null;
};

/** Challenge ratings below 1, as Open5e writes them. */
const FRACTIONS: Record<string, string> = { '0.125': '1/8', '0.250': '1/4', '0.500': '1/2' };

/** "0.125" is "1/8", "10.000" is "10". */
const challenge = (rating: string): string => FRACTIONS[rating] ?? String(Number(rating));

function sizeOf(creature: Open5eCreature): string {
  const die = HIT_DIE.exec(creature.hit_dice)?.[1] ?? '';
  return SIZE_BY_DIE[die] ?? capital(creature.size);
}

function speedOf(creature: Open5eCreature): string {
  const moves: [string, number | null][] = [
    ['', creature.walk],
    ['Burrow', creature.burrow],
    ['Climb', creature.climb],
    ['Fly', creature.fly],
    ['Swim', creature.swim],
  ];
  return moves
    .filter(([, feet]) => feet !== null)
    .map(([name, feet]) => {
      const hover = name === 'Fly' && creature.hover ? ' (hover)' : '';
      return `${name ? `${name} ` : ''}${feet} ft${hover}`;
    })
    .join(', ');
}

/** The muted line: skills, senses, languages, as the SRD lists them. */
function notesOf(creature: Open5eCreature): string[] {
  const skills = SKILLS.flatMap((skill) => {
    const bonus = numberField(creature, `skill_bonus_${skill}`);
    const name = skill
      .split('_')
      .map((word, i) => (i ? word : capital(word)))
      .join(' ');
    return bonus === null ? [] : [`${name} ${signedPlain(bonus)}`];
  });
  const senses = (['blindsight', 'darkvision', 'tremorsense', 'truesight'] as const).flatMap((sense) => {
    const range = numberField(creature, `${sense}_range`);
    return range ? [`${capital(sense)} ${range} ft`] : [];
  });
  return [
    skills.length ? `Skills ${skills.join(', ')}` : '',
    `Senses ${[...senses, `Passive Perception ${creature.passive_perception}`].join('; ')}`,
    creature.languages_desc ? `Languages ${creature.languages_desc}` : '',
  ].filter(Boolean);
}

const DEFENCE_FIELDS: Record<Defence, keyof Open5eCreature> = {
  resist: 'damage_resistances_display',
  immune: 'damage_immunities_display',
  vulnerable: 'damage_vulnerabilities_display',
  never: 'condition_immunities_display',
};

/** "Fire Breath (Recharge 5–6)", "Dominate Mind (2/Day)": the uses after the name, unless the name has them. */
function actionName(action: Open5eAction): string {
  const { uses_type: type, uses_param: param } = action;
  const name = action.name.trim();
  if (name.includes('(')) return name;
  const SIX = 6;
  if (type === 'RECHARGE_ON_ROLL' && param) return `${name} (Recharge ${param === SIX ? '6' : `${param}–6`})`;
  if (type === 'RECHARGE' && param) return `${name} (Recharge ${param === SIX ? '6' : `${param}–6`})`;
  if (type === 'PER_DAY' && param) return `${name} (${param}/Day)`;
  const cost = action.legendary_action_cost ?? 1;
  return cost > 1 ? `${name} (Costs ${cost} Actions)` : name;
}

/**
 * An attack roll's outcome, which Open5e writes without the SRD's "Hit:": "reach 5 ft. 5 (1d6 + 2)", "reach 5 ft. 1
 * Piercing damage" and "reach 60 ft. The target has…" get it back. Groups: the range or reach before, the outcome.
 * Matches "reach 10 ft. 13 (1d10" and "range 80/320 ft. 5 (1d6"; doesn't match "ft. Hit: 5 (1d6" or "ft. or range", nor a "5 ft." after
 * the "Hit:" (the lookahead stops the search there).
 * Try it: https://regex101.com/?regex=(Attack%20Roll%3A(%3F%3A(%3F!Hit%3A)%5B%5E%5Cn%5D)*%3F(%3F%3Aft%5C.%7Cfeet%5C.))%20(%3F!Hit%3A%7Cor%20)(%3F%3D%5CS)&testString=Melee%20Attack%20Roll%3A%20%2B14%2C%20reach%2010%20ft.%2013%20(1d10%20%2B%208)
 */
const ATTACK_DAMAGE = /(Attack Roll:(?:(?!Hit:)[^\n])*?(?:ft\.|feet\.)) (?!Hit:|or )(?=\S)/;
/**
 * "5 ft. or range 120 ft.": the dot ends the abbreviation, not a sentence, and reads as one in metres ("1.5 m. or").
 * Matches "ft. " in "reach 5 ft. or range"; doesn't match "ft. Hit:" or "ft." at the end.
 * Try it: https://regex101.com/?regex=%5Cbft%5C.%20(%3F%3Dor%20)&flags=g&testString=reach%205%20ft.%20or%20range%20120%20ft.%20Hit%3A
 */
const FT_OR = /\bft\. (?=or )/g;
/**
 * Blank lines inside a text (before a spell list): an entry's lines follow each other in a stat block.
 * Matches the "\n\n" in "spells:\n\n- At Will"; doesn't match a single "\n".
 * Try it: https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=spells%3A%0A%0A-%20At%20Will
 */
const BLANK_LINES = /\n\s*\n/g;
const textOf = (text: string): string => text.replace(BLANK_LINES, '\n').trim();
/**
 * The SRD's italic lead-ins, which Open5e writes plain: "Hit:", "Failure:", "Success:", "Failure or Success:",
 * "Trigger:", "Response:". Group: the word or words.
 * Matches "Failure or Success:" and "Hit:"; doesn't match "*Hit:*" or "Hitting:".
 * Try it: https://regex101.com/?regex=(%3F%3C!%5C*)%5Cb(Failure%20or%20Success%7CFailure%7CSuccess%7CHit%7CTrigger%7CResponse)%3A&flags=g&testString=Failure%20or%20Success%3A%20x.%20Hit%3A%205
 */
const LEAD_IN = /(?<!\*)\b(Failure or Success|Failure|Success|Hit|Trigger|Response):/g;
const withHit = (text: string): string =>
  textOf(text).replace(ATTACK_DAMAGE, '$1 Hit: ').replace(FT_OR, 'ft ').replace(LEAD_IN, '*$1:*');

const BOX_BY_TYPE: Record<Open5eAction['action_type'], Group['kind']> = {
  ACTION: 'actions',
  BONUS_ACTION: 'bonus',
  REACTION: 'reactions',
  LEGENDARY_ACTION: 'legendary',
};

function groupsOf(traits: Open5eTrait[], actions: Open5eAction[]): Group[] {
  const traitEntries: Entry[] = traits.map((t) => ({ name: t.name.trim(), text: textOf(t.desc) }));
  const sorted = [...actions].sort(
    (a, b) => (a.order_in_statblock ?? 0) - (b.order_in_statblock ?? 0) || a.name.localeCompare(b.name),
  );
  const actionGroups = (['actions', 'bonus', 'reactions', 'legendary'] as const).flatMap((kind): Group[] => {
    const entries = sorted
      .filter((a) => BOX_BY_TYPE[a.action_type] === kind)
      .map((a) => ({ name: actionName(a), text: withHit(a.desc) }));
    if (!entries.length) return [];
    return [{ kind, entries }];
  });
  return [...(traitEntries.length ? [{ kind: 'traits' as const, entries: traitEntries }] : []), ...actionGroups];
}

/**
 * Spaces in hit dice: "20d10 + 40" is kept as "20d10+40".
 * Matches " " in "20d10 + 40"; doesn't match anything in "3d6".
 * Try it: https://regex101.com/?regex=%5Cs%2B&flags=g&testString=20d10%20%2B%2040
 */
const SPACES = /\s+/g;

function monsterOf(row: Row<Open5eCreature>, traits: Open5eTrait[], actions: Open5eAction[]): Monster {
  const c = { ...row.fields, ...CORRECTIONS[row.pk] };
  const scores = ABILITY_NAMES.map((name) => numberField(c, `ability_score_${name}`));
  // The SRD 5.2 table lists every save; the app keeps only those that differ from the modifier (the proficient ones).
  const saves = ABILITY_NAMES.map((name, i) => {
    const save = numberField(c, `saving_throw_${name}`);
    const score = scores[i];
    return save !== null && score !== null && score !== undefined && save !== modifier(score) ? save : null;
  });
  const type = [capital(c.type), c.subcategory ? `(${c.subcategory})` : ''].filter(Boolean).join(' ');
  return {
    id: `srd:${row.pk.slice(KEY_PREFIX.length)}`,
    source: 'srd',
    name: c.name,
    kind: `${sizeOf(c)} ${type}`,
    cr: challenge(c.challenge_rating),
    ac: c.armor_class,
    hp: c.hit_points,
    hpDice: c.hit_dice.replace(SPACES, ''),
    speed: speedOf(c),
    initiative: c.initiative_bonus,
    scores,
    saves,
    defences: Object.fromEntries(
      DEFENCES.flatMap((key) => {
        const text = String(c[DEFENCE_FIELDS[key]] ?? '');
        return text ? [[key, capital(text)]] : [];
      }),
    ),
    notes: notesOf(c),
    groups: groupsOf(traits, actions),
  };
}

/** Every SRD 5.2 creature, by name. */
export function convertOpen5e(data: Open5eData): Monster[] {
  const byParent = <T extends { parent: string }>(rows: Row<T>[]): Map<string, T[]> =>
    rows.reduce(
      (map, row) => map.set(row.fields.parent, [...(map.get(row.fields.parent) ?? []), row.fields]),
      new Map(),
    );
  const traits = byParent(data.traits);
  const actions = byParent(data.actions);
  return data.creatures
    .filter((row) => row.pk.startsWith(KEY_PREFIX))
    .map((row) => monsterOf(row, traits.get(row.pk) ?? [], actions.get(row.pk) ?? []))
    .sort((a, b) => a.name.localeCompare(b.name));
}
