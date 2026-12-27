// The spells of a monster's stat block: which words of an ability's text name a spell, and what the monster casts it
// with. The names and texts come from MPMB's list and the game master's add-on scripts (engine/spell-text.ts); a name
// neither knows stays plain text. No screen code here, so every rule has a test (spells.test.ts).
import type { ListedSpell } from '../engine/spell-text.ts';
import type { Entry, Monster } from './monster.ts';

/** A run of an ability's text; `spell` when it names one, with the level it is cast at when the text says so. */
export interface SpellPiece {
  text: string;
  spell?: ListedSpell;
  level?: number;
}

/** Finds the spells in a text (spellFinder). */
export type SpellFinder = (text: string) => SpellPiece[];

/** What a monster casts with: null where its stat block doesn't say. */
export interface Casting {
  dc: number | null;
  attack: number | null;
}

/**
 * An ability in which names of spells mean spells: "Light" and "Shield" are words of their own elsewhere.
 * Matches "casts", "Spellcasting", "to cast Fear", German "wirkt" and "Zauberwirken"; doesn't match "castle".
 * Try it: https://regex101.com/?regex=%5Cbcasts%3F%5Cb%7Cspellcasting%7Czauber%7C%5Cbwirkt%5Cb&flags=i&testString=The%20dragon%20uses%20Spellcasting%20to%20cast%20Fear.
 */
const CASTS = /\bcasts?\b|spellcasting|zauber|\bwirkt\b/i;

export const castsSpells = ({ name, text }: Entry): boolean => CASTS.test(name) || CASTS.test(text);

/** Whether any ability of a stat block casts, so that the list of spells is needed. */
export const hasSpells = (monster: Pick<Monster, 'groups'>): boolean =>
  monster.groups.some((group) => group.entries.some(castsSpells));

/** A name as a pattern: its own letters only, an apostrophe as any keyboard writes it, any space between words. */
const pattern = (name: string): string =>
  name
    .trim()
    .replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`)
    .replace(/['‘’´`]/g, "['‘’´`]")
    .replace(/\s+/g, String.raw`\s+`);

const plainName = (name: string): string =>
  name
    .replace(/[‘’´`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * What stands before a name in a list: the start, a comma, a colon, a dot of a bullet or a mark of bold or italics.
 * Matches the ends of "At Will: ", "Light, " and "- **At Will:** "; doesn't match the end of "casts ".
 * Try it: https://regex101.com/?regex=(%3F%3A%5E%7C%5B%2C%3B%3A*%E2%80%A2%5D)%5Cs*%24&testString=At%20Will%3A%20
 */
const LISTED_BEFORE = /(?:^|[,;:*•])\s*$/;
/**
 * What stands after a name in a list: the end, a comma, a full stop, a mark or a bracket.
 * Matches the starts of ", Light", ". " and " (level 5 version)"; doesn't match the start of " Speed".
 * Try it: https://regex101.com/?regex=%5E%5Cs*(%3F%3A%24%7C%5B%2C%3B.*(%5D)&testString=%20(level%205%20version)
 */
const LISTED_AFTER = /^\s*(?:$|[,;.*(])/;
/**
 * A capitalised word right before a name makes it part of another: "Bright" in "Bright Light", but not an article or a
 * joining word that starts a sentence. Its group is that word.
 * Matches "Bright " in "in Bright "; doesn't match "casts ".
 * Try it: https://regex101.com/?regex=(%3F%3A%5E%7C%5B%5E%5Cp%7BL%7D%5D)(%5Cp%7BLu%7D%5Cp%7BL%7D*)%5Cs%2B%24&flags=u&testString=in%20Bright%20
 */
const CAPITAL_BEFORE = /(?:^|[^\p{L}])(\p{Lu}\p{L}*)\s+$/u;
const SMALL_WORDS = new Set(['the', 'a', 'an', 'if', 'when', 'while', 'or', 'and', 'cast', 'der', 'die', 'das']);
/** The same right after it: "Speed" in "Fly Speed". Try it: https://regex101.com/?regex=%5E%5Cs%2B%5Cp%7BLu%7D&flags=u&testString=%20Speed */
const CAPITAL_AFTER = /^\s+\p{Lu}/u;

/**
 * The level a spell is cast at, right after its name. One of the groups is the number.
 * Matches " (level 5 version)", "* (5th-level version)" and " (Grad 5)"; doesn't match " (self only)".
 * Try it: https://regex101.com/?regex=%5E%5B%5Cs*%5D*%5C((%3F%3A(%3F%3Alevel%7Cgrad)%5Cs*(%5B1-9%5D)%7C(%5B1-9%5D)(%3F%3Ast%7Cnd%7Crd%7Cth%7C%5C.)%5B%5Cs-%5D*(%3F%3Alevel%7Cgrad))&flags=i&testString=%20(level%205%20version)
 */
const LEVEL = /^[\s*]*\((?:(?:level|grad)\s*([1-9])|([1-9])(?:st|nd|rd|th|\.)[\s-]*(?:level|grad))/i;

/**
 * Words in marks of bold or italics. Groups: the marks, the words.
 * Matches "*light, mage hand*" and "**Fear**"; doesn't match "fly*".
 * Try it: https://regex101.com/?regex=(%5C*%7B1%2C3%7D)(%5B%5E*%5Cn%5D%2B)%5C1&flags=g&testString=**Fear**%20or%20*light%2C%20mage%20hand*
 */
const EMPHASIS = /(\*{1,3})([^*\n]+)\1/g;

/**
 * Where the marks round a spell's name stand in a text. The name is cut out as a button, and each half of the pair
 * would be left beside it as a plain "*".
 */
const marksRound = (text: string, spells: readonly number[]): Set<number> =>
  new Set(
    [...text.matchAll(EMPHASIS)].flatMap(({ index, 0: whole, 1: marks = '' }) => {
      const end = index + whole.length;
      if (!spells.some((at) => at > index && at < end)) return [];
      return Array.from(marks).flatMap((_, i) => [index + i, end - 1 - i]);
    }),
  );

/** Whether a match is the spell and not a part of other words. `exact`: written with the name's own capitals. */
function isName(before: string, after: string, exact: boolean): boolean {
  if (LISTED_BEFORE.test(before) && LISTED_AFTER.test(after)) return true;
  if (!exact || CAPITAL_AFTER.test(after)) return false;
  const word = CAPITAL_BEFORE.exec(before)?.[1];
  return word === undefined || SMALL_WORDS.has(word.toLowerCase());
}

/** The names as one pattern, or null for more than the browser takes. */
function anyOf(names: readonly string[]): RegExp | null {
  try {
    return new RegExp(String.raw`(?<![\p{L}\d])(?:${names.join('|')})(?![\p{L}\d])`, 'giu');
  } catch {
    return null;
  }
}

/** Every place where the pattern matches. None when it is too big: some browsers say so only at the first search. */
function placesOf(any: RegExp, text: string): RegExpExecArray[] {
  try {
    return [...text.matchAll(any)];
  } catch {
    return [];
  }
}

/**
 * The letters of all names together that go into one search, several thousand spells: the browser reads the pattern
 * at the first search, and the page stands still meanwhile.
 */
const NAMES_MAX = 60_000;

/**
 * A finder for the spells of a list. Of two with the same name the add-on script's counts. Names past NAMES_MAX stay
 * plain text.
 */
export function spellFinder(spells: readonly ListedSpell[]): SpellFinder {
  const byName = new Map<string, { spell: ListedSpell; name: string }>();
  let letters = 0;
  [...spells.filter((spell) => spell.added), ...spells.filter((spell) => !spell.added)].forEach((spell) =>
    [spell.name, spell.alt].forEach((name) => {
      const key = plainName(name);
      if (!key || byName.has(key) || letters + key.length > NAMES_MAX) return;
      letters += key.length;
      byName.set(key, { spell, name });
    }),
  );
  if (!byName.size) return (text) => [{ text }];
  // The longest name first: "Mass Cure Wounds" is no "Cure Wounds".
  const any = anyOf([...byName.keys()].sort((a, b) => b.length - a.length).map(pattern));
  if (!any) return (text) => [{ text }];

  return (text) => {
    const found = placesOf(any, text).flatMap(({ index, 0: written }) => {
      const known = byName.get(plainName(written));
      const end = index + written.length;
      const after = text.slice(end);
      const exact = known !== undefined && written.replace(/[‘’´`]/g, "'") === known.name.replace(/[‘’´`]/g, "'");
      if (!known || !isName(text.slice(0, index), after, exact)) return [];
      const level = LEVEL.exec(after);
      const piece = { text: written, spell: known.spell, ...(level ? { level: Number(level[1] ?? level[2]) } : {}) };
      return [{ index, end, piece }];
    });
    const marks = marksRound(
      text,
      found.map(({ index }) => index),
    );
    /** The words from one place to another, without those marks. */
    const words = (from: number, to: number): SpellPiece[] => {
      const run = Array.from({ length: to - from }, (_, i) => (marks.has(from + i) ? '' : text[from + i])).join('');
      return run ? [{ text: run }] : [];
    };
    const pieces = found.flatMap(({ index, piece }, i) => [...words(found[i - 1]?.end ?? 0, index), piece]);
    return pieces.length ? [...pieces, ...words(found.at(-1)?.end ?? 0, text.length)] : [{ text }];
  };
}

/**
 * The save DC of a monster's spells. Its group is the number.
 * Matches "spell save DC 17" and "Zauberrettungswurf-SG 15"; doesn't match "Wisdom Saving Throw: DC 14".
 * Try it: https://regex101.com/?regex=(%3F%3Aspell%20save%7Czauber%5B%5E.()%5D%7B0%2C40%7D%3F)%5Cs*-%3F(%3F%3ADC%7CSG)%5Cs*(%5Cd%2B)&flags=i&testString=(spell%20save%20DC%2017%2C%20%2B9%20to%20hit%20with%20spell%20attacks)
 */
const SPELL_DC = /(?:spell save|zauber[^.()]{0,40}?)\s*-?(?:DC|SG)\s*(\d+)/i;
/**
 * The bonus of its spell attacks. Its group is the bonus.
 * Matches "+9 to hit with spell attacks"; doesn't match "+9 to hit, reach 5 ft".
 * Try it: https://regex101.com/?regex=(%5B%2B%5Cu2212-%5D%5Cd%2B)%20to%20hit%20with%20spell%20attacks&flags=i&testString=%2B9%20to%20hit%20with%20spell%20attacks
 */
const SPELL_ATTACK = /([+−-]\d+) to hit with spell attacks/i;

const numberIn = (text: string, wanted: RegExp): number | null => {
  const found = wanted.exec(text)?.[1];
  return found === undefined ? null : Number(found.replace('−', '-'));
};

/** What the monster casts an ability's spells with: as the ability says, else as its Spellcasting does. */
export function castingOf(monster: Pick<Monster, 'groups'>, entry: Entry): Casting {
  const own = { dc: numberIn(entry.text, SPELL_DC), attack: numberIn(entry.text, SPELL_ATTACK) };
  if (own.dc !== null) return own;
  const texts = monster.groups.flatMap((group) => group.entries.map(({ text }) => text));
  const main = texts.find((text) => SPELL_DC.test(text)) ?? '';
  return { dc: numberIn(main, SPELL_DC), attack: own.attack ?? numberIn(main, SPELL_ATTACK) };
}

/** Whether a spell needs an attack roll. */
export const isSpellAttack = ({ text }: Pick<ListedSpell, 'text'>): boolean => /spell attack/i.test(text);

/** A spell's text as it is drawn: paragraphs, and tables as rows of cells. */
export type SpellBlock = { rows: null; text: string } | { rows: string[][] };

/** A run of tabs is one column break: MPMB pads short cells with more of them. */
const TABS = /\t+/;

/** The text in its paragraphs and tables. MPMB's ***bold italics*** become plain bold, as the stat block writes it. */
export function spellBlocks(text: string): SpellBlock[] {
  const blocks: SpellBlock[] = [];
  const lines = text.replaceAll('***', '**').split('\n');
  for (const line of lines.map((one) => one.trim()).filter(Boolean)) {
    if (line.includes('\t')) {
      const row = line.split(TABS).map((cell) => cell.trim());
      const last = blocks.at(-1);
      if (last?.rows) last.rows.push(row);
      else blocks.push({ rows: [row] });
    } else blocks.push({ rows: null, text: line });
  }
  return blocks;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Names of spells are a few words, and all of a list's go into one search. */
const NAME_MAX = 100;
/** Longer than any spell's rules, and than what a spell says of its range, its materials and the like. */
const TEXT_MAX = 20_000;
const FACT_MAX = 500;

const TEXTS = ['alt', 'school', 'time', 'range', 'components', 'duration', 'save', 'text'] as const;

/**
 * The spells the engine answered: a script can write anything, so each field is what it should be or empty, and no
 * longer than it can sensibly be. One with an odd name is left out, the others stay.
 */
export function readSpells(answer: unknown): ListedSpell[] {
  if (!Array.isArray(answer)) return [];
  return answer.filter(isRecord).flatMap((spell) => {
    const { name, level } = spell;
    if (typeof name !== 'string' || !name.trim() || name.length > NAME_MAX) return [];
    const texts = Object.fromEntries(
      TEXTS.map((key) => {
        const value = typeof spell[key] === 'string' ? spell[key] : '';
        return [key, value.slice(0, key === 'text' ? TEXT_MAX : FACT_MAX)];
      }),
    ) as Record<(typeof TEXTS)[number], string>;
    return [
      {
        ...texts,
        // A name cut short is no name.
        alt: texts.alt.length > NAME_MAX ? '' : texts.alt,
        name,
        level: typeof level === 'number' && Number.isInteger(level) ? level : 0,
        concentration: spell.concentration === true,
        added: spell.added === true,
      },
    ];
  });
}
