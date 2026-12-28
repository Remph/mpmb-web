// The print layout's choices: which parts a character has something to print for, and how the
// pencil marks are drawn. Kept out of the components so they can be tested on the reference characters.
import { MAIN_NOTES, readNotesPages } from './notes.ts';
import type { NotesPage } from './notes.ts';
import { linesOf, textRuns, valueOf } from './read.ts';
import { isReady, readSpells } from './spells.ts';
import type { Spell, SpellMark, SpellSource } from './spells.ts';
import { namedLines, textBlocks, withTables } from './text-blocks.ts';
import type { TextLine } from './text-blocks.ts';
import type { FieldViews } from '../worker/views.ts';

/** The parts of the print, in the order they print: what is looked up at the table first, the person last. */
export const PRINT_PARTS = ['main', 'features', 'spells', 'inventory', 'notes', 'profile'] as const;
export type PrintPart = (typeof PRINT_PARTS)[number];

/** Notes for the paper: the sheet's own Notes box (`page` is null), or a notes page with its number in the app. */
export interface PaperNotes extends NotesPage {
  page: number | null;
}

/** The sheet's own notes, then its notes pages, those with any text: empty ones would print as a heading alone. */
export const filledNotes = (fields: FieldViews): PaperNotes[] =>
  [
    { prefix: '', title: '', page: null, left: valueOf(fields, MAIN_NOTES), right: '' },
    ...readNotesPages(fields).map((page, i) => ({ ...page, page: i + 1 })),
  ].filter((notes) => notes.left.trim() !== '' || notes.right.trim() !== '');

/** Every part the character has something for: no Spells part without spell sheet pages, no Notes without notes. */
export function printableParts(fields: FieldViews): PrintPart[] {
  return PRINT_PARTS.filter(
    (part) =>
      (part !== 'spells' || readSpells(fields).length > 0) && (part !== 'notes' || filledNotes(fields).length > 0),
  );
}

/**
 * Circles or boxes to tick, one per use: the used ones filled, unless the page is printed blank for a
 * pencil. A negative or broken count draws nothing.
 */
export function marks(total: number, used: number, blank: boolean): boolean[] {
  return Array.from({ length: Math.max(0, Math.floor(total) || 0) }, (_, i) => !blank && i < used);
}

/** What is left of a pool ("40" of "40 HP"), empty when printed blank or when MPMB wrote no number. */
export const poolLeft = (max: number | null, used: number, blank: boolean): string =>
  blank || max === null ? '' : String(Math.max(0, max - used));

/** A mark in a spell row's first column on paper. */
export interface PaperMark {
  kind: 'box' | 'star' | 'circle';
  on: boolean;
}

/**
 * A spell's marks on paper, like the Spells tab reads them: ★ for an always prepared spell (MPMB counts it as
 * prepared too, so it has to be asked first), else the box the player ticks, then a circle for a cast
 * without a slot. A species' once-a-day spell is always prepared and has the circle as well. The circle is a
 * pencil mark; the box is not, since prepared spells change only on a long rest.
 */
export function spellMarks(mark: SpellMark, blank: boolean): PaperMark[] {
  const out: PaperMark[] = [];
  if (mark.always) out.push({ kind: 'star', on: false });
  else if (mark.prepared !== null) out.push({ kind: 'box', on: mark.prepared });
  if (mark.free !== null) out.push({ kind: 'circle', on: !blank && mark.freeUsed });
  return out;
}

/** A list of spells the player chooses from after a long rest: a class that prepares, not a feat or a staff. */
const isChosenFrom = (source: SpellSource): boolean =>
  source.levels.some((level) => level.spells.some((spell) => spell.mark.prepared !== null && !spell.mark.always));

/** Whether "Ready today" says anything: without a spell to choose, every spell is ready every day. */
export const choosesSpells = (fields: FieldViews): boolean => readSpells(fields).some(isChosenFrom);

/** A source's spells for the paper: those it can cast today, and those that wait to be prepared. */
export interface PaperSpells {
  source: SpellSource;
  /** The player chooses from it after a long rest. */
  chosen: boolean;
  /** It prints under its levels; the others are short lists under their own name, each spell with its level. */
  byLevel: boolean;
  ready: SpellSource['levels'];
  rest: SpellSource['levels'];
}

/** A longer list needs its levels as headings when it is the character's main one (a sorcerer who knows every spell). */
const SHORT_LIST = 6;

/** The sources for the paper, the ones the player chooses from first; the others keep the sheet's order. */
export function paperSpells(sources: SpellSource[]): PaperSpells[] {
  const only = (source: SpellSource, wanted: (spell: Spell) => boolean): SpellSource['levels'] =>
    source.levels
      .map((level) => ({ ...level, spells: level.spells.filter(wanted) }))
      .filter((level) => level.spells.length > 0);
  const chooses = sources.some(isChosenFrom);
  const isLong = (source: SpellSource): boolean =>
    source.levels.reduce((sum, level) => sum + level.spells.length, 0) > SHORT_LIST;
  return sources
    .map((source) => ({
      source,
      chosen: isChosenFrom(source),
      byLevel: isChosenFrom(source) || sources.length === 1 || (!chooses && isLong(source)),
      ready: only(source, isReady),
      rest: only(source, (spell) => !isReady(spell)),
    }))
    .toSorted((a, b) => Number(b.chosen) - Number(a.chosen));
}

/** A line of the allies or enemies: the name, and what stands behind it in brackets ("(cultist)"). */
export interface ListedName {
  name: string;
  note: string;
}

/** Longer lines are sentences, not names. */
const LONGEST_NAME = 80;

/** Allies or enemies written as one name per line; null for a text, which prints as it is. */
export function listedNames(text: string): ListedName[] | null {
  const lines = linesOf(text)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length || lines.some((line) => line.length > LONGEST_NAME || line.endsWith('.'))) return null;
  return lines.map((line) => {
    const at = line.indexOf(' (');
    return at < 0 ? { name: line, note: '' } : { name: line.slice(0, at), note: line.slice(at + 1) };
  });
}

/** Letters on a line of a half-width column, counted low: too much room only moves a title, too little leaves it alone. */
const COLUMN_LETTERS = 54;
/** The height in mm of a line of text and of a name or a table's row. */
const TEXT_LINE = 3.8;
const TALL_LINE = 5;
/** No more than a sheet has, or there would be no place at all for the title. */
const MOST_ROOM = 200;

const textHeight = (letters: number): number => Math.max(1, Math.ceil(letters / COLUMN_LETTERS)) * TEXT_LINE;
const lettersOf = (runs: { text: string }[]): number => runs.reduce((sum, run) => sum + run.text.length, 0);

const lineHeight = ({ line, gap }: TextLine): number =>
  (gap ? TALL_LINE : 0) +
  1 +
  ('heading' in line
    ? TALL_LINE
    : (line.runs.some((run) => run.role === 'name') ? TALL_LINE - TEXT_LINE : 0) + textHeight(lettersOf(line.runs)));

/**
 * About how high (mm) the first piece of a text is that stays in one piece on paper: a name with its first lines, or
 * with its table. A title has to keep that much room below it (print.css, --room): Firefox moves the piece to the next
 * sheet when it doesn't fit, and left the title behind. A paragraph without a name above it (a player's own note) breaks
 * between its lines, so it needs none: counted whole, a long one left half a sheet empty above its title.
 */
export function firstPiece(text: string): number {
  const piece = withTables(textBlocks(namedLines(text), true))[0] ?? [];
  const [first] = piece;
  if (piece.length === 1 && first?.kind === 'lines' && first.lines.length === 1) return 0;
  const height = piece.reduce(
    (sum, block) =>
      sum +
      (block.kind === 'table'
        ? block.rows.length * TALL_LINE
        : block.lines.reduce((lines, line) => lines + lineHeight(line), 0)),
    0,
  );
  return Math.min(MOST_ROOM, Math.ceil(height));
}

/** The same for a magic item, whose name stands above its whole description. */
export const itemPiece = (description: string): number =>
  Math.min(MOST_ROOM, Math.ceil(TALL_LINE + textHeight(lettersOf(textRuns(description)))));
