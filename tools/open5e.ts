// Turns the SRD 5.2 creatures as the Open5e project keeps them (open5e-api, data/v2/wizards-of-the-coast/srd-2024/)
// into the game master's area's own monster data (src/dm/monster.ts): all 331 monsters and animals of the SRD, where
// MPMB's creature list has only the 121 its companion pages need.
//
// Only the SRD's own content is taken (CC-BY-4.0, by Wizards of the Coast; Open5e's licence leaves it under the SRD's
// licence): names, numbers and the stat block texts. tools/make-srd-monsters.ts downloads the three files from a pinned
// commit and writes src/dm/data/srd-creatures.json; nothing of Open5e's is kept in this repo.
//
// What Open5e loses, put back here: the "Hit:" before an attack's damage, the italic lead-ins, the hags' Coven Magic
// and the SRD 5.2.1's few changed numbers (CORRECTIONS, ACTION_CORRECTIONS). Each stat block's header (size, type and
// tags, speed, resistances, vulnerabilities, immunities, senses, Legendary Action uses) comes from the SRD 5.2.1 PDF
// itself (tools/srd-pdf.ts): Open5e's lacks every vulnerability, every Bludgeoning, Piercing and Slashing resistance
// and many condition immunities. Not shown: gear.
import { DEFENCES, modifier } from '../src/dm/monster.ts';
import type { Entry, Group, Monster } from '../src/dm/monster.ts';
import type { SrdHeader } from './srd-pdf.ts';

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
  // Saves, skills and languages that differ from the SRD 5.2.1 (compared against the PDF on 2026-12-10).
  'srd-2024_mastiff': { saving_throw_wisdom: 3 },
  'srd-2024_swarm-of-rats': { saving_throw_dexterity: 2 },
  'srd-2024_panther': { skill_bonus_stealth: 7 },
  'srd-2024_blink-dog': { languages_desc: "Blink Dog; understands Elvish and Sylvan but can't speak them" },
  'srd-2024_mage': { languages_desc: 'Common plus three other languages' },
};
/**
 * Actions that differ from the SRD 5.2.1 (Open5e's are the SRD 5.2's), by Open5e's key. Every attack bonus, save DC,
 * damage and entry name of the 331 was compared against the PDF on 2026-12-10; these were all that differed.
 */
const ACTION_CORRECTIONS: Record<string, Partial<Open5eAction>> = {
  'srd-2024_awakened-tree_slam': { desc: 'Melee Attack Roll: +6, reach 10 ft. 14 (3d6 + 4) Bludgeoning damage.' },
  'srd-2024_axe-beak_beak': { desc: 'Melee Attack Roll: +4, reach 5 ft. 6 (1d8 + 2) Slashing damage.' },
  'srd-2024_priest_spellcasting': {
    desc:
      'The priest casts one of the following spells, using Wisdom as the spellcasting ability (spell save DC 13):\n\n' +
      '- **At Will:** Light, Thaumaturgy\n- **1/Day:** Spirit Guardians',
  },
  // Open5e names the pudding's reaction after the one above it in its file.
  'srd-2024_black-pudding-split': { name: 'Split' },
};

/** The hags' Coven Magic, which Open5e lacks (SRD 5.2.1 text; the Night Hag's save DC is 14, the others' 11). */
const covenMagic = (parent: string, dc: number): Row<Open5eTrait> => ({
  pk: `${parent}_coven-magic`,
  fields: {
    parent,
    name: 'Coven Magic',
    desc:
      'While within 30 feet of at least two hag allies, the hag can cast one of the following spells, requiring no ' +
      "Material components, using the spell's normal casting time, and using Intelligence as the spellcasting " +
      `ability (spell save DC ${dc}): Augury, Find Familiar, Identify, Locate Object, Scrying, or Unseen Servant. ` +
      'The hag must finish a Long Rest before using this trait to cast that spell again.',
  },
});
const MISSING_TRAITS: Row<Open5eTrait>[] = [
  covenMagic('srd-2024_green-hag', 11),
  covenMagic('srd-2024_night-hag', 14),
  covenMagic('srd-2024_sea-hag', 11),
];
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

/** The muted line: skills, senses (the PDF's, see tools/srd-pdf.ts), languages, as the SRD lists them. */
function notesOf(creature: Open5eCreature, header: SrdHeader): string[] {
  const skills = SKILLS.flatMap((skill) => {
    const bonus = numberField(creature, `skill_bonus_${skill}`);
    const name = skill
      .split('_')
      .map((word) => (word === 'of' ? word : capital(word)))
      .join(' ');
    return bonus === null ? [] : [`${name} ${signedPlain(bonus)}`];
  });
  return [
    skills.length ? `Skills ${skills.join(', ')}` : '',
    `Senses ${header.senses}`,
    creature.languages_desc ? `Languages ${creature.languages_desc}` : '',
  ].filter(Boolean);
}

/** The header's defences as the app keeps them: only those the stat block lists, in the app's order. */
function defencesOf(header: SrdHeader): Monster['defences'] {
  return Object.fromEntries(DEFENCES.flatMap((key) => (header[key] ? [[key, header[key]]] : [])));
}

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
 * Italics written with underscores ("_Trigger:_" in Open5e's reactions); the app's marks (src/dm/marks.ts) read
 * asterisks only. Group: the text.
 * Matches "_Trigger:_" and "_Response:_"; doesn't match "snake_case" or "__".
 * Try it: https://regex101.com/?regex=(%3F%3C!%5Cw)_(%5B%5E_%5Cn%5D%2B)_(%3F!%5Cw)&flags=g&testString=_Trigger%3A_%20x.%20_Response%3A_%20snake_case
 */
const UNDERSCORE_EM = /(?<!\w)_([^_\n]+)_(?!\w)/g;
/**
 * Blank lines inside a text (before a spell list): an entry's lines follow each other in a stat block.
 * Matches the "\n\n" in "spells:\n\n- At Will"; doesn't match a single "\n".
 * Try it: https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=spells%3A%0A%0A-%20At%20Will
 */
const BLANK_LINES = /\n\s*\n/g;
/**
 * Links to a rule that Open5e left half converted, "name|source|text to show": only the text to show stays. A name of
 * several words has no start of its own, so the ones that occur are listed; test/srd-monsters.test.ts fails on any "|"
 * left in a text.
 * Matches "Sphere [Area of Effect]|XPHB|" in "a 20-foot-radius Sphere [Area of Effect]|XPHB|Sphere", "Cover|XPHB|" in
 * "has Cover|XPHB|Total Cover" and "Short Rest|XPHB|"; doesn't match "Total Cover" or "Short or Long Rest".
 * Try it: https://regex101.com/?regex=%5Cb(%3F%3A%5Cw%2B%20%5C%5BArea%20of%20Effect%5C%5D%7CCover%7CShort%20Rest)%5C%7CXPHB%5C%7C&flags=g&testString=a%20Sphere%20%5BArea%20of%20Effect%5D%7CXPHB%7CSphere%2C%20has%20Cover%7CXPHB%7CTotal%20Cover%2C%20a%20Short%20Rest%7CXPHB%7CShort%20or%20Long%20Rest
 */
const RULE_LINK = /\b(?:\w+ \[Area of Effect\]|Cover|Short Rest)\|XPHB\|/g;
const textOf = (text: string): string =>
  text.replace(RULE_LINK, '').replace(BLANK_LINES, '\n').replace(UNDERSCORE_EM, '*$1*').trim();
/**
 * The SRD's italic lead-ins, which Open5e writes plain: "Hit:", "Failure:", "Success:", "Failure or Success:",
 * "Trigger:", "Response:". Group: the word or words.
 * Matches "Failure or Success:" and "Hit:"; doesn't match "*Hit:*" or "Hitting:".
 * Try it: https://regex101.com/?regex=(%3F%3C!%5C*)%5Cb(Failure%20or%20Success%7CFailure%7CSuccess%7CHit%7CTrigger%7CResponse)%3A&flags=g&testString=Failure%20or%20Success%3A%20x.%20Hit%3A%205
 */
const LEAD_IN = /(?<!\*)\b(Failure or Success|Failure|Success|Hit|Trigger|Response):/g;
const withLeadIns = (text: string): string => text.replace(FT_OR, 'ft ').replace(LEAD_IN, '*$1:*');
const withHit = (text: string): string => withLeadIns(textOf(text).replace(ATTACK_DAMAGE, '$1 Hit: '));

const BOX_BY_TYPE: Record<Open5eAction['action_type'], Group['kind']> = {
  ACTION: 'actions',
  BONUS_ACTION: 'bonus',
  REACTION: 'reactions',
  LEGENDARY_ACTION: 'legendary',
};

function groupsOf(traits: Open5eTrait[], actions: Open5eAction[], legendaryUses: number | null): Group[] {
  // Traits have no attack rolls, but saving throws with their outcomes ("Death Burst", "Stench").
  const traitEntries: Entry[] = [...traits]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({ name: t.name.trim(), text: withLeadIns(textOf(t.desc)) }));
  const sorted = [...actions].sort(
    (a, b) => (a.order_in_statblock ?? 0) - (b.order_in_statblock ?? 0) || a.name.localeCompare(b.name),
  );
  const actionGroups = (['actions', 'bonus', 'reactions', 'legendary'] as const).flatMap((kind): Group[] => {
    const entries = sorted
      .filter((a) => BOX_BY_TYPE[a.action_type] === kind)
      .map((a) => ({ name: actionName(a), text: withHit(a.desc) }));
    if (!entries.length) return [];
    return [kind === 'legendary' && legendaryUses ? { kind, uses: legendaryUses, entries } : { kind, entries }];
  });
  return [...(traitEntries.length ? [{ kind: 'traits' as const, entries: traitEntries }] : []), ...actionGroups];
}

/**
 * Spaces in hit dice: "20d10 + 40" is kept as "20d10+40".
 * Matches " " in "20d10 + 40"; doesn't match anything in "3d6".
 * Try it: https://regex101.com/?regex=%5Cs%2B&flags=g&testString=20d10%20%2B%2040
 */
const SPACES = /\s+/g;

function monsterOf(
  row: Row<Open5eCreature>,
  header: SrdHeader,
  traits: Open5eTrait[],
  actions: Open5eAction[],
): Monster {
  const c = { ...row.fields, ...CORRECTIONS[row.pk] };
  const scores = ABILITY_NAMES.map((name) => numberField(c, `ability_score_${name}`));
  // The SRD 5.2 table lists every save; the app keeps only those that differ from the modifier (the proficient ones).
  const saves = ABILITY_NAMES.map((name, i) => {
    const save = numberField(c, `saving_throw_${name}`);
    const score = scores[i];
    return save !== null && score !== null && score !== undefined && save !== modifier(score) ? save : null;
  });
  return {
    id: `srd:${row.pk.slice(KEY_PREFIX.length)}`,
    source: 'srd',
    name: c.name,
    kind: header.kind,
    cr: challenge(c.challenge_rating),
    ac: c.armor_class,
    hp: c.hit_points,
    hpDice: c.hit_dice.replace(SPACES, ''),
    speed: header.speed,
    initiative: c.initiative_bonus,
    scores,
    saves,
    defences: defencesOf(header),
    notes: notesOf(c, header),
    groups: groupsOf(traits, actions, header.legendaryUses),
  };
}

/**
 * Every SRD 5.2 creature, by name, with its header from the SRD 5.2.1 PDF (tools/srd-pdf.ts). A creature the PDF
 * lacks stops the conversion: its header would be Open5e's, the one with the gaps.
 */
export function convertOpen5e(data: Open5eData, headers: ReadonlyMap<string, SrdHeader>): Monster[] {
  const headerOf = (row: Row<Open5eCreature>): SrdHeader => {
    const header = headers.get(row.fields.name);
    if (!header) throw new Error(`${row.fields.name}: no stat block of that name in the SRD 5.2.1 PDF`);
    return header;
  };
  const byParent = <T extends { parent: string }>(rows: Row<T>[]): Map<string, T[]> =>
    rows.reduce(
      (map, row) => map.set(row.fields.parent, [...(map.get(row.fields.parent) ?? []), row.fields]),
      new Map(),
    );
  // groupsOf sorts traits by name, as the SRD lists them, so an added one lands in its place.
  const traits = byParent([...data.traits, ...MISSING_TRAITS]);
  const actions = byParent(
    data.actions.map((row) => {
      const fix = ACTION_CORRECTIONS[row.pk];
      return fix ? { ...row, fields: { ...row.fields, ...fix } } : row;
    }),
  );
  return data.creatures
    .filter((row) => row.pk.startsWith(KEY_PREFIX))
    .map((row) => monsterOf(row, headerOf(row), traits.get(row.pk) ?? [], actions.get(row.pk) ?? []))
    .sort((a, b) => a.name.localeCompare(b.name));
}
