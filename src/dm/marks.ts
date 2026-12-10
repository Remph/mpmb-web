// The key words of a stat block's text, marked so the eye finds them (the group's game master, 2026-12-09:
// "highlight key words (conditions, saves, damage values etc.) so that they are immediately visible"). Three marks, one look each (mock
// round 2): to hit and save DC, damage, conditions. Damage always shows its average; the dice come along for the
// "Damage dice" switch. Works on any text, so a pasted monster gets the same marks as one that came with the app.
import { averageOf } from './monster.ts';

export type Segment =
  | { kind: 'text'; text: string }
  /** "+8" before "to hit", or "DC 15 Wis". */
  | { kind: 'hit'; text: string }
  /** The average ("15"), and the dice when the text has them. */
  | { kind: 'damage'; text: string; dice?: string }
  | { kind: 'condition'; text: string }
  /** *Failure*: MPMB's emphasis. */
  | { kind: 'em'; text: string }
  /** **At Will**: MPMB's bold. */
  | { kind: 'strong'; text: string };

/** Damage types: SRD 5.2.1 in English, and as a German stat block would write them. */
const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
  'säure',
  'wucht',
  'kälte',
  'feuer',
  'energie',
  'blitz',
  'nekrotisch',
  'stich',
  'gift',
  'psychisch',
  'gleißend',
  'hieb',
  'schall',
];

/** The conditions of SRD 5.2.1, in English and German. */
const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
  'blind',
  'bezaubert',
  'taub',
  'erschöpfung',
  'verängstigt',
  'gepackt',
  'kampfunfähig',
  'unsichtbar',
  'gelähmt',
  'versteinert',
  'vergiftet',
  'liegend',
  'festgesetzt',
  'betäubt',
  'bewusstlos',
];

const ABILITY_WORDS =
  'strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha|stärke|geschicklichkeit|konstitution|intelligenz|weisheit|charisma';
/** Dice inside the patterns below: "2d8+4", "d6", "1d6 − 1", and German "2W6". */
const DICE = String.raw`\d*[dw]\d+(?:\s*[+−-]\s*\d+)?`;
/**
 * A damage type after the number: "slashing", and German as one word or two ("Stichschaden", "nekrotischen Schaden").
 */
const TYPE = String.raw`(?=\s+(?:${DAMAGE_TYPES.join('|')})(?:en|er|e)?(?:schaden)?(?![\p{L}]))`;
const WORD_END = String.raw`(?![\p{L}])`;

/**
 * One pattern for every mark, tried left to right; each group is one kind:
 * hit "+8" (before "to hit"), roll "+4" (after "Attack Roll:"); dc "DC 15 Wis" or "SG 15"; avg "15 (2d10+4)" before a damage type; dice "2d6" before
 * one; flat "15" before one; condition "Prone"; strong "**At Will**"; em "*Failure*".
 * Matches "+8", "DC 15 Wis", "15 (2d10+4)", "2d6", "15" and "Prone" in
 * "+8 to hit. DC 15 Wis save or 15 (2d10+4) slashing, 2d6 fire, 15 cold and Prone"; doesn't match "15" in "15 m".
 * Try it: https://regex101.com/?regex=(%3F%3Chit%3E%5B%2B%5Cu2212-%5D%5Cd%2B)(%3F%3D%5Cs*to%20hit)%7C(%3F%3Cdc%3E(%3F%3ADC%7CSG)%5Cs*%5Cd%2B)%7C(%3F%3Cflat%3E%5Cd%2B)(%3F%3D%5Cs%2B(%3F%3Afire%7Ccold))&flags=giu&testString=%2B8%20to%20hit.%20DC%2015%20save%2C%2015%20cold%2C%2015%20m
 */
const MARKS = new RegExp(
  [
    String.raw`(?<hit>[+−-]\d+)(?=\s*to hit)`,
    // The SRD 5.2's own wording: "Melee Attack Roll: +4".
    String.raw`(?<=Attack Roll:\s*)(?<roll>[+−-]\d+)`,
    String.raw`(?<dc>(?:DC|SG)\s*\d+(?:\s+(?:${ABILITY_WORDS})${WORD_END})?)`,
    String.raw`(?<avg>\d+)\s*\(\s*(?<avgDice>${DICE})\s*\)${TYPE}`,
    String.raw`(?<![\p{L}\d])(?<dice>${DICE})${TYPE}`,
    String.raw`(?<![\p{L}\d.,])(?<flat>\d+)${TYPE}`,
    String.raw`(?<![\p{L}])(?<condition>${CONDITIONS.join('|')})${WORD_END}`,
    String.raw`\*\*(?<strong>[^*\n]+)\*\*`,
    String.raw`\*(?<em>[^*\n]+)\*`,
  ].join('|'),
  'giu',
);

/** One match as a segment. */
function markOf(groups: Record<string, string | undefined>, whole: string): Segment {
  if (groups['hit'] !== undefined) return { kind: 'hit', text: groups['hit'] };
  if (groups['roll'] !== undefined) return { kind: 'hit', text: groups['roll'] };
  if (groups['dc'] !== undefined) return { kind: 'hit', text: groups['dc'] };
  if (groups['avg'] !== undefined) return { kind: 'damage', text: groups['avg'], dice: groups['avgDice'] ?? '' };
  if (groups['dice'] !== undefined) {
    const dice = groups['dice'];
    const average = averageOf(dice);
    return average === null ? { kind: 'text', text: whole } : { kind: 'damage', text: String(average), dice };
  }
  if (groups['flat'] !== undefined) return { kind: 'damage', text: groups['flat'] };
  if (groups['condition'] !== undefined) return { kind: 'condition', text: groups['condition'] };
  if (groups['strong'] !== undefined) return { kind: 'strong', text: groups['strong'] };
  return { kind: 'em', text: groups['em'] ?? whole };
}

/** A text cut into plain runs and marked words. */
export function marked(text: string): Segment[] {
  const matches = [...text.matchAll(MARKS)];
  const { segments, end } = matches.reduce<{ segments: Segment[]; end: number }>(
    (acc, match) => {
      const start = match.index;
      const before: Segment[] = start > acc.end ? [{ kind: 'text', text: text.slice(acc.end, start) }] : [];
      return {
        segments: [...acc.segments, ...before, markOf(match.groups ?? {}, match[0])],
        end: start + match[0].length,
      };
    },
    { segments: [], end: 0 },
  );
  return end < text.length ? [...segments, { kind: 'text', text: text.slice(end) }] : segments;
}

/** One line of an entry's text: plain, or a row of a die table ("1<tab>Curdle. ..."), which gets its number cell. */
export type TextLine = { roll: string; text: string } | { roll: null; text: string };

/**
 * A die table's row: a roll or a range, a tab or two spaces, then the text. Groups: the roll, the text.
 * Matches "1\tCurdle. DC 15" and "5-6  Roar."; doesn't match "1 goblin appears".
 * Try it: https://regex101.com/?regex=%5E(%5Cd%2B(%3F%3A%5B%E2%80%93-%5D%5Cd%2B)%3F)(%3F%3A%5Ct%7C%5Cs%7B2%2C%7D)%5Cs*(.%2B)%24&testString=5-6%20%20Roar.
 */
const TABLE_ROW = /^(\d+(?:[\u2013-]\d+)?)(?:\t|\s{2,})\s*(.+)$/;

/** A die table's row ("1  Curdle. ..."): the parser keeps it in the entry before instead of starting one. */
export const isTableRow = (line: string): boolean => TABLE_ROW.test(line);

/** An entry's text in its lines: the first runs on after the name, the rest are lines or table rows of their own. */
export function textLines(text: string): TextLine[] {
  return text.split('\n').map((line) => {
    const row = TABLE_ROW.exec(line);
    return row ? { roll: row[1] ?? '', text: row[2] ?? '' } : { roll: null, text: line };
  });
}
