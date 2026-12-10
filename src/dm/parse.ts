// A stat block pasted or typed as text, read into a monster (M19, the first way to add one, as the group's game master
// asked: a template whose headings sort the lines into boxes by themselves). And the way back, a monster as that text,
// so the form and the text show the same monster and an SRD monster can be copied and changed.
//
// What it reads, in English or German, in any order before the first heading:
//   the name (the first line), the kind and challenge ("Large Fey, CR 9"), AC, HP (a number, dice, or both),
//   Speed, Initiative, the six scores ("STR 18 DEX 14 ...", the 2024 table "Str 18 +4 +4" or German "ST 18 +4 +4",
//   or 2014's names over their numbers), Saving Throws,
//   Resistances, Immunities, Vulnerabilities, Condition Immunities; Skills, Senses, Languages and any other line
//   become the muted line at the end.
// 2014 writes the traits after "Challenge ..." without a heading: they are read as the Traits box.
// Then a heading on a line of its own starts a box: the six the template names, or one of the monster's own. In a
// box, "Name. Text" starts an entry; a line without one belongs to the entry before (a die table's rows).
// Nothing typed is thrown away: a line it doesn't understand stays as a note, and the report says so. The parts that
// are hard to guess (what a heading of the monster's own looks like) are tested in parse.test.ts, with every SRD
// monster written out and read back the same.
import { ABILITIES, DEFENCES, averageOf, modifier, signed, plainDice } from './monster.ts';
import type { Defence, Entry, Group, GroupKind, Monster } from './monster.ts';
import { isTableRow, marked } from './marks.ts';

/** What the reading found, for the line under the text box. */
export interface ParseReport {
  boxes: number;
  entries: number;
  /** To hit and save DCs, damage, conditions: what the stat block marks. */
  marks: number;
  /** Headings with nothing under them ("Lair Actions"), left out of the block. */
  empty: string[];
  /** Lines before the first heading it didn't know, kept in the muted line. */
  notes: string[];
}

export type MonsterData = Omit<Monster, 'id' | 'source'>;

export interface Parsed {
  monster: MonsterData;
  report: ParseReport;
}

type KnownKind = Exclude<GroupKind, 'other'>;

/** The headings of the template, in English and German, by the box they start. "(3)" after one is read as uses. */
const HEADINGS: Record<KnownKind, string[]> = {
  traits: ['traits', 'base traits', 'features', 'merkmale', 'eigenschaften'],
  actions: ['actions', 'aktionen'],
  bonus: ['bonus actions', 'bonusaktionen'],
  reactions: ['reactions', 'reaktionen'],
  legendary: ['legendary actions', 'legendäre aktionen'],
  lair: ['lair actions', 'hortaktionen'],
};

/** The words a line before the first heading starts with, by the defence it names. */
const DEFENCE_KEYS: Record<Defence, string[]> = {
  resist: [
    'damage resistances',
    'schadensresistenzen',
    'resistances',
    'resistance',
    'resists',
    'resistenzen',
    'resistenz',
    'resistent',
  ],
  immune: ['damage immunities', 'schadensimmunitäten', 'immunities', 'immunity', 'immune', 'immunitäten', 'immun'],
  vulnerable: [
    'damage vulnerabilities',
    'schadensanfälligkeiten',
    'vulnerabilities',
    'vulnerability',
    'vulnerable',
    'anfälligkeiten',
    'anfälligkeit',
    'anfällig',
  ],
  never: ['condition immunities', 'zustandsimmunitäten'],
};
const SAVE_KEYS = ['saving throws', 'saves', 'rettungswürfe'];
/** Lines that belong in the muted line at the end, understood as such. */
const NOTE_KEYS = [
  'skills',
  'senses',
  'languages',
  'gear',
  'proficiency bonus',
  'fertigkeiten',
  'sinne',
  'sprachen',
  'ausrüstung',
  'übungsbonus',
];

/**
 * Each ability's names in a stat block, short and long, English and German (2014 "STÄ", 2024 "ST"); in ABILITIES
 * order. The two-letter German ones count in capitals only (see SHORT_GERMAN), so "in 10 minutes" is no score.
 */
const ABILITY_WORDS: string[][] = [
  ['str', 'strength', 'stä', 'stärke', 'st'],
  ['dex', 'dexterity', 'ges', 'geschicklichkeit', 'ge'],
  ['con', 'constitution', 'kon', 'konstitution', 'ko'],
  ['int', 'intelligence', 'intelligenz', 'in'],
  ['wis', 'wisdom', 'wei', 'weisheit', 'we'],
  ['cha', 'charisma', 'ch'],
];
/** The German two-letter names ("ST", "IN"): read only as typed in capitals. */
const SHORT_GERMAN = 2;
const abilityName = (word: string): boolean => word.length !== SHORT_GERMAN || word === word.toUpperCase();
const abilityIndex = (word: string): number => ABILITY_WORDS.findIndex((words) => words.includes(lower(word)));
/** Every name, longest first, so "strength" is tried before "str". */
const ABILITY_ALTERNATIVES = ABILITY_WORDS.flat()
  .sort((a, b) => b.length - a.length)
  .join('|');

// A typed minus or dash, "−" or "–", read as "-". Doesn't match "-".
// Try it: https://regex101.com/?regex=%5B%E2%88%92%E2%80%93%5D&flags=g&testString=%2B3%20%E2%88%921%20%E2%80%932
const MINUS_SIGNS = /[−–]/g;
// A character with a meaning in a pattern: "." in "Armor Class." and "(" in "(x)". Doesn't match "a".
// Try it: https://regex101.com/?regex=%5B.%2A%2B%3F%5E%24%7B%7D%28%29%7C%5B%5C%5D%5C%5C%5D&flags=g&testString=a.b%28c%29
const PATTERN_CHARS = /[.*+?^${}()|[\]\\]/g;
// A line break of any system: "\r\n", "\r" or "\n".
// Try it: https://regex101.com/?regex=%5Cr%5Cn%3F&flags=g&testString=a%0D%0Ab
const WINDOWS_BREAKS = /\r\n?/g;
// Any run of white space: " " in "2d8 + 4". Doesn't match "2d8".
// Try it: https://regex101.com/?regex=%5Cs%2B&flags=g&testString=2d8%20%2B%204
const SPACES = /\s+/g;

const minus = (text: string): string => text.replace(MINUS_SIGNS, '-');
const lower = (text: string): string => text.trim().toLowerCase();

/**
 * "Key: value" or "Key value" at a line's start, the key one of `words`; its group is the value. For the saves'
 * words it matches "Saving Throws Con +8, Wis +7" and "Saves: Con +8", not "Savings".
 * Try it: https://regex101.com/?regex=%5E%28%3F%3Asaving%20throws%7Csaves%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28.%2A%29%24&flags=iu&testString=Saving%20Throws%20Con%20%2B8%2C%20Wis%20%2B7
 */
function keyed(words: readonly string[]): RegExp {
  const alternatives = words.map((w) => w.replace(PATTERN_CHARS, '\\$&')).join('|');
  // The pattern of the comment above, with `words` as the keys. Try it: https://regex101.com/?regex=%5E%28%3F%3Asaving%20throws%7Csaves%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28.%2A%29%24&flags=iu&testString=Saving%20Throws%20Con%20%2B8%2C%20Wis%20%2B7
  return new RegExp(`^(?:${alternatives})(?![\\p{L}])\\s*:?\\s*(.*)$`, 'iu');
}

const SAVES_LINE = keyed(SAVE_KEYS);
const NOTE_LINE = keyed(NOTE_KEYS);
const DEFENCE_LINES = Object.fromEntries(DEFENCES.map((key) => [key, keyed(DEFENCE_KEYS[key])])) as Record<
  Defence,
  RegExp
>;

// AC in a header line: "AC 16", "Armor Class 16", "RK: 16". Its group is the number. Doesn't match "ACE 3".
// Try it: https://regex101.com/?regex=%5Cb%28%3F%3AAC%7CArmou%3Fr%20Class%7CRK%7CR%C3%BCstungsklasse%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28%5Cd%2B%29&flags=iu&testString=AC%2016%2C%20HP%20220
const AC = /\b(?:AC|Armou?r Class|RK|Rüstungsklasse)(?![\p{L}])\s*:?\s*(\d+)/iu;
// Hit points: "HP 220", "HP 220 (21d10+84)", "HP 21d10+84", "TP 22 (4W8+4)". Groups: the number, the dice. Not "HPX".
// Try it: https://regex101.com/?regex=%5Cb%28%3F%3AHP%7CHit%20Points%7CTP%7CTrefferpunkte%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28%5Cd%2B%28%3F%21%5B%5Cdd%5D%29%29%3F%5Cs%2A%5C%28%3F%5Cs%2A%28%5Cd%2Ad%5Cd%2B%28%3F%3A%5Cs%2A%5B%2B-%5D%5Cs%2A%5Cd%2B%29%3F%29%3F%5Cs%2A%5C%29%3F&flags=iu&testString=HP%20220%20%2821d10%2B84%29
const HP =
  // Matches "HP 220 (21d10+84)", not "HPX 3". Try it: https://regex101.com/?regex=%5Cb%28%3F%3AHP%7CHit%20Points%7CTP%7CTrefferpunkte%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28%5Cd%2B%28%3F%21%5B%5Cdd%5D%29%29%3F%5Cs%2A%5C%28%3F%5Cs%2A%28%5Cd%2Ad%5Cd%2B%28%3F%3A%5Cs%2A%5B%2B-%5D%5Cs%2A%5Cd%2B%29%3F%29%3F%5Cs%2A%5C%29%3F&flags=iu&testString=HP%20220%20%2821d10%2B84%29
  /\b(?:HP|Hit Points|TP|Trefferpunkte)(?![\p{L}])\s*:?\s*(\d+(?![\ddw]))?\s*\(?\s*(\d*[dw]\d+(?:\s*[+-]\s*\d+)?)?\s*\)?/iu;
// The speed, up to the next number's name or the line's end: "Speed 9 m, fly 12 m" from
// "Speed 9 m, fly 12 m, Initiative +3". Its group is the speed. Doesn't match "Speedy".
// Try it: https://regex101.com/?regex=%5Cb%28%3F%3ASpeed%7CBewegungsrate%7CBewegung%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28.%2B%3F%29%5Cs%2A%28%3F%3D%2C%5Cs%2A%28%3F%3AAC%7CHP%7CInitiative%7CRK%7CTP%7CCR%29%5Cb%7C%24%29&flags=iu&testString=Speed%209%20m%2C%20fly%2012%20m%2C%20Initiative%20%2B3
const SPEED =
  // Matches "Speed 9 m, fly 12 m", not "Speedy 3". Try it: https://regex101.com/?regex=%5Cb%28%3F%3ASpeed%7CBewegungsrate%7CBewegung%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28.%2B%3F%29%5Cs%2A%28%3F%3D%2C%5Cs%2A%28%3F%3AAC%7CHP%7CInitiative%7CRK%7CTP%7CCR%29%5Cb%7C%24%29&flags=iu&testString=Speed%209%20m%2C%20fly%2012%20m%2C%20Initiative%20%2B3
  /\b(?:Speed|Bewegungsrate|Bewegung)(?![\p{L}])\s*:?\s*(.+?)\s*(?=,\s*(?:AC|HP|Initiative|Init|RK|TP|Armou?r|Hit Points|Challenge|CR)\b|$)/iu;
// Initiative: "Initiative +3", "Init -1", "Initiative +2 (12)". Its group is the modifier. Doesn't match "Initiate".
// Try it: https://regex101.com/?regex=%5Cb%28%3F%3AInitiative%7CInit%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28%5B%2B-%5D%3F%5Cd%2B%29&flags=iu&testString=Initiative%20%2B2%20%2812%29
const INITIATIVE = /\b(?:Initiative|Init)(?![\p{L}])\s*:?\s*([+-]?\d+)/iu;
// The challenge rating: "CR 9", "CR 1/4", "Challenge 2", "HG 1/8". Its group is the rating. Doesn't match "CRY 3".
// Try it: https://regex101.com/?regex=%5Cb%28%3F%3ACR%7CChallenge%28%3F%3A%20Rating%29%3F%7CHG%7CHerausforderungsgrad%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28%5Cd%2B%28%3F%3A%5C%2F%5Cd%2B%29%3F%29&flags=iu&testString=Large%20Fey%2C%20CR%201%2F4
const CR = /\b(?:CR|Challenge(?: Rating)?|HG|Herausforderungsgrad)(?![\p{L}])\s*:?\s*(\d+(?:\/\d+)?)/iu;
// Commas, dots and spaces at either end of what is left of "Large Fey, CR 9": the ", " in "Large Fey, ".
// Try it: https://regex101.com/?regex=%5E%5B%2C%C2%B7%3B%5Cs%5D%2B%7C%5B%2C%C2%B7%3B%5Cs%5D%2B%24&flags=gu&testString=Large%20Fey%2C%20
const EDGE_PUNCTUATION = /^[,·;\s]+|[,·;\s]+$/gu;

/**
 * A score: "STR 18", "Str 18 +4 +4" (the 2024 table: score, modifier, save), "STR 18 (+4)". Groups: the ability,
 * the score, the save when the table gives one. Doesn't match "Con +8" (a save without a score).
 * Try it: https://regex101.com/?regex=%28%3F%3C%21%5B%5Cp%7BL%7D%5D%29%28str%7Cdex%7Ccon%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28%5Cd%2B%29%28%3F%3A%5Cs%2A%5C%28%3F%5Cs%2A%5B%2B-%5D%5Cd%2B%28%3F%3A%5Cs%2A%5C%29%29%3F%28%3F%3A%5Cs%2B%28%5B%2B-%5D%5Cd%2B%29%29%3F%29%3F&flags=giu&testString=Str%2018%20%2B4%20%2B4%20Dex%2014%20Con%20%2B8
 */
const SCORE = new RegExp(
  // The pattern of the comment above, with every ability's names. Try it: https://regex101.com/?regex=%28%3F%3C%21%5B%5Cp%7BL%7D%5D%29%28str%7Cdex%7Ccon%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%3A%3F%5Cs%2A%28%5Cd%2B%29%28%3F%3A%5Cs%2A%5C%28%3F%5Cs%2A%5B%2B-%5D%5Cd%2B%28%3F%3A%5Cs%2A%5C%29%29%3F%28%3F%3A%5Cs%2B%28%5B%2B-%5D%5Cd%2B%29%29%3F%29%3F&flags=giu&testString=Str%2018%20%2B4%20%2B4%20Dex%2014%20Con%20%2B8
  `(?<![\\p{L}])(${ABILITY_ALTERNATIVES})(?![\\p{L}])\\s*:?\\s*(\\d+)(?:\\s*\\(?\\s*[+-]\\d+(?:\\s*\\))?(?:\\s+([+-]\\d+))?)?`,
  'giu',
);
/**
 * A save in the saves line: "Con +8". Groups: the ability, the bonus. Doesn't match "Con 18".
 * Try it: https://regex101.com/?regex=%28con%7Cwis%29%28%3F%21%5B%5Cp%7BL%7D%5D%29%5Cs%2A%28%5B%2B-%5D%5Cd%2B%29&flags=giu&testString=Con%20%2B8%2C%20Wis%20%2B7
 */
const SAVE = new RegExp(`(${ABILITY_ALTERNATIVES})(?![\\p{L}])\\s*([+-]\\d+)`, 'giu');

/**
 * A heading with its uses: "Legendary Actions (3)" gives "Legendary Actions" and 3; "Lair Actions:" gives
 * "Lair Actions". Groups: the words, the number.
 * Try it: https://regex101.com/?regex=%5E%28.%2B%3F%29%5Cs%2A%28%3F%3A%5C%28%28%5Cd%2B%29%5C%29%29%3F%5Cs%2A%3A%3F%24&testString=Legendary%20Actions%20%283%29
 */
const HEADING = /^(.+?)\s*(?:\((\d+)\))?\s*:?$/;

/**
 * An entry's start, "Name. Text": a name of up to 60 letters without a full stop (brackets allowed, "Claw (1)",
 * "Scare (1/Day)"), a full stop, then the text. Doesn't match "1\tCurdle. DC 15" (a table row) or "Hit: 15".
 * Try it: https://regex101.com/?regex=%5E%28%5B%5E.%5Ct%5D%7B1%2C60%7D%3F%29%5C.%5Cs%2B%28.%2A%29%24&testString=Claw%20%281%29.%20One%20Claw%20attack.
 */
const ENTRY = /^([^.\t]{1,60}?)\.\s+(.*)$/;

// A line that ends like a sentence or a list: "appear." or "cold,". Doesn't match "Mill Sprites".
// Try it: https://regex101.com/?regex=%5B.%21%3F%3B%2C%3A%5D%24&testString=two%20sprites%20appear.
const SENTENCE_END = /[.!?;,]$/;
// Any letter: "M" in "Mill Sprites". Doesn't match "110".
// Try it: https://regex101.com/?regex=%5Cp%7BL%7D&flags=u&testString=110%20Mill
const LETTER = /\p{L}/u;
// A colon at the end of a heading: ":" in "Mill Sprites:".
// Try it: https://regex101.com/?regex=%3A%24&testString=Mill%20Sprites%3A
const TRAILING_COLON = /:$/;

/**
 * The legendary actions a round, as 2024 or 2014 write them: "Legendary Action Uses: 3", "can take 3 legendary
 * actions". Groups: the number in either. Doesn't match "Legendary Actions (3)" (the heading reads that).
 * Try it: https://regex101.com/?regex=%28%3F%3Alegendary%20action%20uses%7Clegend%C3%A4re%20aktionen%20pro%20runde%29%5Cs%2A%3A%3F%5Cs%2A%28%5Cd%2B%29%7Ccan%20take%20%28%5Cd%2B%29%20legendary%20actions&flags=iu&testString=Legendary%20Action%20Uses%3A%203%20%284%20in%20Lair%29
 */
const USES = /(?:legendary action uses|legendäre aktionen pro runde)\s*:?\s*(\d+)|can take (\d+) legendary actions/iu;

/**
 * A score on its own, with its modifier: "8 (-1)", "14". The 2014 layout's line under the names is only these.
 * Matches "8 (-1)" and "14" in "8 (-1) 14"; doesn't match "STR".
 * Try it: https://regex101.com/?regex=%5Cd%2B%28%3F%3A%5Cs%2A%5C%28%5Cs%2A%5B%2B-%5D%5Cd%2B%5Cs%2A%5C%29%29%3F%5Cs%2A&flags=g&testString=8%20%28-1%29%2014%20%28%2B2%29
 */
const SCORE_ONLY = /\d+(?:\s*\(\s*[+-]\d+\s*\))?\s*/g;

/**
 * The books' "ft." in a speed, kept without its dot: "30 ft., swim 40 ft." is shown as "9 m, swim 12 m", not "9 m.,".
 * Matches "ft." in "30 ft., swim"; doesn't match "ft" in "30 ft".
 * Try it: https://regex101.com/?regex=%5Cbft%5C.&flags=g&testString=30%20ft.%2C%20swim%2040%20ft.
 */
const FEET_DOT = /\bft\./g;

/**
 * The 2024 table's column heads: "MOD SAVE MOD SAVE MOD SAVE", German "MOD RW".
 * Matches "MOD SAVE MOD SAVE"; doesn't match "Mod 3".
 * Try it: https://regex101.com/?regex=%5E%28%3F%3A%28%3F%3Amod%7Csave%7Crw%29%5Cs%2A%29%2B%24&flags=i&testString=MOD%20SAVE%20MOD%20SAVE
 */
const TABLE_HEADS = /^(?:(?:mod|save|rw)\s*)+$/i;

/**
 * The 2014 challenge line, on its own: "Challenge 1/4 (50 XP)", "Herausforderungsgrad 2". Traits follow it there
 * without a heading. Doesn't match "Large Fey, CR 9" (the template's line) or "CR 1/4 (XP 50)" (2024 has "Traits").
 * Try it: https://regex101.com/?regex=%5E%28%3F%3AChallenge%7CHerausforderungsgrad%29%28%3F%21%5B%5Cp%7BL%7D%5D%29&flags=iu&testString=Challenge%201%2F4%20%2850%20XP%29
 */
const CHALLENGE_LINE = /^(?:Challenge|Herausforderungsgrad)(?![\p{L}])/iu;

/** A short line on its own can be a heading of the monster's own; a longer one is text. */
const OWN_HEADING_MAX = 40;

/** The box a heading starts, or null when the line isn't one of the template's headings. */
function knownHeading(line: string): { kind: KnownKind; uses?: number } | null {
  const match = HEADING.exec(line.trim());
  if (!match) return null;
  const words = lower(match[1] ?? '');
  const kind = (Object.keys(HEADINGS) as KnownKind[]).find((k) => HEADINGS[k].includes(words));
  if (!kind) return null;
  return match[2] ? { kind, uses: Number(match[2]) } : { kind };
}

/**
 * A heading of the monster's own: a short line on its own after an empty one, which isn't an entry ("Name. Text")
 * and doesn't end like a sentence. "Mill Sprites" is one; "At 110 hit points two sprites appear." isn't.
 */
function ownHeading(line: string, afterBlank: boolean): boolean {
  const text = line.trim();
  return (
    afterBlank &&
    text.length > 0 &&
    text.length <= OWN_HEADING_MAX &&
    !ENTRY.test(text) &&
    !SENTENCE_END.test(text) &&
    LETTER.test(text)
  );
}

type Header = Omit<MonsterData, 'groups'> & { unknown: string[] };

const BLANK_HEADER: Header = {
  name: '',
  kind: '',
  cr: '',
  ac: null,
  hp: null,
  hpDice: '',
  speed: '',
  initiative: null,
  scores: ABILITIES.map(() => null),
  saves: ABILITIES.map(() => null),
  defences: {},
  notes: [],
  unknown: [],
};

/** A copy of `values` with the abilities `found` names set: [[index, value], ...]. */
const withAbilities = (values: (number | null)[], found: [number, number][]): (number | null)[] =>
  values.map((value, i) => found.find(([index]) => index === i)?.[1] ?? value);

/** What a saves line sets: "Con +8, Wis +7". */
function savesFrom(text: string): [number, number][] {
  return [...text.matchAll(SAVE)].flatMap((m): [number, number][] => {
    const index = abilityName(m[1] ?? '') ? abilityIndex(m[1] ?? '') : -1;
    return index < 0 ? [] : [[index, Number(m[2])]];
  });
}

/** What a defence line sets. 2024 writes damage and conditions in one: "Immunities Poison; Poisoned". */
function defencesFrom(key: Defence, value: string): Partial<Record<Defence, string>> {
  if (key !== 'immune') return { [key]: value };
  const [damage, conditions] = value.split(';').map((s) => s.trim());
  return { ...(damage ? { immune: damage } : {}), ...(conditions ? { never: conditions } : {}) };
}

/** Hit points as written, else the average of their dice. */
const hitPoints = (written: string | undefined, dice: string): number | null =>
  written ? Number(written) : averageOf(dice);

/** The numbers a header line names: scores, AC, hit points, speed, initiative, challenge. Null when none. */
function numbersFrom(header: Header, line: string): Header | null {
  const scores = [...line.matchAll(SCORE)].flatMap((m) => {
    const index = abilityName(m[1] ?? '') ? abilityIndex(m[1] ?? '') : -1;
    const score = Number(m[2]);
    // The 2024 table gives every save; only one the monster is proficient in differs from the modifier.
    const save = m[3] === undefined || Number(m[3]) === modifier(score) ? null : Number(m[3]);
    return index < 0 ? [] : [{ index, score, save }];
  });
  const ac = AC.exec(line);
  const hp = HP.exec(line);
  const hasHp = Boolean(hp && (hp[1] || hp[2]));
  const speed = SPEED.exec(line);
  const initiative = INITIATIVE.exec(line);
  const cr = CR.exec(line);
  if (!scores.length && !ac && !hasHp && !speed && !initiative && !cr) return null;
  // German dice ("4W8") are kept as "4d8", the way the rest of the app writes them.
  const hpDice = hasHp ? plainDice(hp?.[2] ?? '').replace(SPACES, '') : header.hpDice;
  return {
    ...header,
    scores: withAbilities(
      header.scores,
      scores.map((s) => [s.index, s.score]),
    ),
    saves: withAbilities(
      header.saves,
      scores.flatMap((s): [number, number][] => (s.save === null ? [] : [[s.index, s.save]])),
    ),
    ac: ac ? Number(ac[1]) : header.ac,
    hpDice,
    hp: hasHp ? hitPoints(hp?.[1], hpDice) : header.hp,
    speed: speed ? (speed[1] ?? '').replace(FEET_DOT, 'ft') : header.speed,
    initiative: initiative ? Number(initiative[1]) : header.initiative,
    cr: cr ? (cr[1] ?? '') : header.cr,
  };
}

/** "Large Fey, CR 9" as the kind: the line without its challenge rating. */
const kindOf = (line: string): string => line.replace(CR, '').replace(EDGE_PUNCTUATION, '').trim();

/** The header with one more line read. `second`: the line right after the name, which may be the kind. */
function readHeaderLine(header: Header, raw: string, second: boolean): Header {
  const line = minus(raw.trim());
  const saves = SAVES_LINE.exec(line);
  if (saves) return { ...header, saves: withAbilities(header.saves, savesFrom(saves[1] ?? '')) };
  // Condition immunities first: "Condition Immunities" must not be read as a line of damage immunities.
  const defence = (['never', 'immune', 'resist', 'vulnerable'] as const).find((key) => DEFENCE_LINES[key].test(line));
  if (defence) {
    const value = DEFENCE_LINES[defence].exec(line)?.[1] ?? '';
    return { ...header, defences: { ...header.defences, ...defencesFrom(defence, value) } };
  }
  // Skills, senses, languages: a note even when a number in it looks like a score ("Senses ... IN 10 m").
  if (!second && NOTE_LINE.test(line)) return { ...header, notes: [...header.notes, line] };
  // The 2024 table's column heads ("MOD SAVE MOD SAVE", German "MOD RW"): understood, nothing to keep.
  if (TABLE_HEADS.test(line)) return header;
  const numbers = numbersFrom(header, line);
  // The kind's line may carry the challenge rating: "Large Fey, CR 9".
  if (numbers && second && CR.test(line) && !AC.test(line) && kindOf(line)) return { ...numbers, kind: kindOf(line) };
  if (numbers) return numbers;
  // The line right after the name, when it is nothing else, is the kind ("Small Fey (Goblinoid), Neutral Evil").
  if (second) return { ...header, kind: line };
  const unknown = NOTE_LINE.test(line) ? header.unknown : [...header.unknown, line];
  return { ...header, notes: [...header.notes, line], unknown };
}

/**
 * The 2014 layout's scores, names over numbers ("STR DEX CON ..." then "8 (-1) 14 (+2) ..."), or each name over its
 * number, joined into one line the score pattern reads: "STR 8 (-1) DEX 14 (+2) ...".
 */
function joinedScores(lines: string[]): string[] {
  return lines.reduce<string[]>((out, line, i) => {
    const names = out.at(-1)?.split(SPACES) ?? [];
    const numbers = [...minus(line).matchAll(SCORE_ONLY)].map((m) => m[0].trim());
    const onlyNames = i > 1 && names.length && names.every((w) => abilityName(w) && abilityIndex(w) >= 0);
    if (onlyNames && numbers.length === names.length && minus(line).replace(SCORE_ONLY, '').trim() === '')
      return [...out.slice(0, -1), names.map((name, n) => `${name} ${numbers[n]}`).join(' ')];
    return [...out, line];
  }, []);
}

function readHeader(lines: string[]): Header {
  const filled = joinedScores(lines.map((l) => l.trim()).filter(Boolean));
  const named: Header = { ...BLANK_HEADER, name: filled[0] ?? '' };
  return filled.slice(1).reduce((header, line, i) => readHeaderLine(header, line, i === 0), named);
}

type OpenGroup = Group & { heading: string };

/** A box with one more line: a new entry ("Name. Text"), or more text for the one before. */
function withLine(group: OpenGroup, line: string): OpenGroup {
  const uses = group.kind === 'legendary' && group.uses === undefined ? USES.exec(line) : null;
  const counted = uses ? { ...group, uses: Number(uses[1] ?? uses[2]) } : group;
  const last = counted.entries.at(-1);
  // "1  Curdle. DC 15 ..." looks like an entry named "1  Curdle", but under an entry it is a row of its die table.
  const entry = last && isTableRow(line) ? null : ENTRY.exec(line);
  if (entry)
    return { ...counted, entries: [...counted.entries, { name: (entry[1] ?? '').trim(), text: entry[2] ?? '' }] };
  if (last)
    return { ...counted, entries: [...counted.entries.slice(0, -1), { ...last, text: `${last.text}\n${line}` }] };
  return { ...counted, entries: [{ name: '', text: line }] };
}

/** The boxes after the first heading, and the headings that had nothing under them. */
function readBody(lines: string[]): { groups: Group[]; empty: string[] } {
  const { groups } = lines.reduce<{ groups: OpenGroup[]; blank: boolean }>(
    (acc, raw) => {
      const line = raw.trim();
      if (!line) return { ...acc, blank: true };
      const known = knownHeading(line);
      if (known) return { groups: [...acc.groups, { ...known, entries: [], heading: line }], blank: false };
      if (ownHeading(line, acc.blank)) {
        const title = line.replace(TRAILING_COLON, '');
        return { groups: [...acc.groups, { kind: 'other', title, entries: [], heading: line }], blank: false };
      }
      const last = acc.groups.at(-1);
      if (!last) return { ...acc, blank: false };
      return { groups: [...acc.groups.slice(0, -1), withLine(last, line)], blank: false };
    },
    { groups: [], blank: true },
  );
  return {
    groups: groups.filter((g) => g.entries.length).map(({ heading: _, ...group }) => group),
    empty: groups.filter((g) => !g.entries.length).map((g) => g.heading),
  };
}

/** Reads a stat block. The first line is the name; one of the template's headings on its own line ends the header. */
export function parseStatBlock(text: string): Parsed {
  const lines = text.replace(WINDOWS_BREAKS, '\n').split('\n');
  const first = lines.findIndex((line, i) => i > 0 && knownHeading(line) !== null);
  const end = first === -1 ? lines.length : first;
  // 2014 writes the traits after "Challenge ..." without a heading: the first "Name. Text" after it starts them.
  const challenge = lines.slice(0, end).findLastIndex((line, i) => i > 0 && CHALLENGE_LINE.test(line.trim()));
  const traits =
    challenge === -1
      ? -1
      : lines.findIndex(
          (line, i) => i > challenge && i < end && ENTRY.test(line.trim()) && !NOTE_LINE.test(line.trim()),
        );
  const headerEnd = traits === -1 ? end : traits;
  const body = [...(traits === -1 ? [] : [HEADING_TEXT.traits, ...lines.slice(traits, end)]), ...lines.slice(end)];
  const { unknown, ...header } = readHeader(lines.slice(0, headerEnd));
  const { groups, empty } = body.length ? readBody(body) : { groups: [], empty: [] };
  const entries = groups.flatMap((g) => g.entries);
  const marks = entries
    .flatMap((e) => marked(e.text))
    .filter((s) => s.kind === 'hit' || s.kind === 'damage' || s.kind === 'condition').length;
  return {
    monster: { ...header, groups },
    report: { boxes: groups.length, entries: entries.length, marks, empty, notes: unknown },
  };
}

/** The heading a box is written with: the template's words. */
const HEADING_TEXT: Record<KnownKind, string> = {
  traits: 'Traits',
  actions: 'Actions',
  bonus: 'Bonus Actions',
  reactions: 'Reactions',
  legendary: 'Legendary Actions',
  lair: 'Lair Actions',
};
const DEFENCE_TEXT: Record<Defence, string> = {
  resist: 'Resistances',
  immune: 'Immunities',
  vulnerable: 'Vulnerabilities',
  never: 'Condition Immunities',
};
const SHORT = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const CAPITAL = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'];

const entryText = (entry: Entry): string => (entry.name ? `${entry.name}. ${entry.text}` : entry.text);
/** "+3", "-1": a plain minus, which every keyboard types. */
const plain = (n: number): string => minus(signed(n));

/** A monster as the text parseStatBlock reads back: the text box after the form was used, or a copy to change. */
export function statBlockText(monster: MonsterData): string {
  const vitals = [
    monster.ac === null ? '' : `AC ${monster.ac}`,
    monster.hp === null && !monster.hpDice
      ? ''
      : `HP ${[monster.hp ?? '', monster.hpDice ? `(${monster.hpDice})` : ''].filter((x) => x !== '').join(' ')}`,
    monster.speed ? `Speed ${monster.speed}` : '',
    monster.initiative === null ? '' : `Initiative ${plain(monster.initiative)}`,
  ].filter(Boolean);
  const scores = monster.scores.flatMap((s, i) => (s === null ? [] : [`${SHORT[i]} ${s}`]));
  const saves = monster.saves.flatMap((s, i) => (s === null ? [] : [`${CAPITAL[i]} ${plain(s)}`]));
  const defences = DEFENCES.flatMap((key) =>
    monster.defences[key] ? [`${DEFENCE_TEXT[key]} ${monster.defences[key]}`] : [],
  );
  const head = [
    monster.name,
    [monster.kind, monster.cr ? `CR ${monster.cr}` : ''].filter(Boolean).join(', '),
    vitals.join(', '),
    scores.join(' '),
    saves.length ? `Saving Throws ${saves.join(', ')}` : '',
    ...defences,
    ...monster.notes,
  ].filter(Boolean);
  const boxes = monster.groups.map((group) => {
    const title = group.kind === 'other' ? (group.title ?? '') : HEADING_TEXT[group.kind];
    const heading = group.uses ? `${title} (${group.uses})` : title;
    return [heading, ...group.entries.map(entryText)].join('\n');
  });
  return [head.join('\n'), ...boxes].join('\n\n');
}

/** The template: a header to fill in and the six headings, for a new monster's text box. */
export function templateText(): string {
  const header = [
    'Name',
    'Size and type, CR 1',
    'AC 12, HP 22 (4d8+4), Speed 9 m, Initiative +1',
    'STR 10 DEX 10 CON 10 INT 10 WIS 10 CHA 10',
    'Saving Throws',
    'Senses',
    'Languages',
  ];
  return [header.join('\n'), ...Object.values(HEADING_TEXT)].join('\n\n');
}
