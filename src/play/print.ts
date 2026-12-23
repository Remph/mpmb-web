// The print layout's choices: which parts a character has something to print for, and how the
// pencil marks are drawn. Kept out of the components so they can be tested on the reference characters.
import { readNotesPages } from './notes.ts';
import { linesOf } from './read.ts';
import { isReady, readSpells } from './spells.ts';
import type { Spell, SpellMark, SpellSource } from './spells.ts';
import type { FieldViews } from '../worker/views.ts';

/** The parts of the print, in the order they print: what is looked up at the table first, the person last. */
export const PRINT_PARTS = ['main', 'features', 'spells', 'inventory', 'notes', 'profile'] as const;
export type PrintPart = (typeof PRINT_PARTS)[number];

/** Notes pages with any text: an empty page would print as a heading alone. */
export const filledNotesPages = (fields: FieldViews) =>
  readNotesPages(fields).filter((page) => page.left.trim() !== '' || page.right.trim() !== '');

/** Every part the character has something for: no Spells part without spell sheet pages, no Notes without notes. */
export function printableParts(fields: FieldViews): PrintPart[] {
  return PRINT_PARTS.filter(
    (part) =>
      (part !== 'spells' || readSpells(fields).length > 0) && (part !== 'notes' || filledNotesPages(fields).length > 0),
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
  /** The player chooses from it: it prints under its levels. The others are short lists under their own name. */
  chosen: boolean;
  ready: SpellSource['levels'];
  rest: SpellSource['levels'];
}

/** The sources for the paper, the ones the player chooses from first; the others keep the sheet's order. */
export function paperSpells(sources: SpellSource[]): PaperSpells[] {
  const only = (source: SpellSource, wanted: (spell: Spell) => boolean): SpellSource['levels'] =>
    source.levels
      .map((level) => ({ ...level, spells: level.spells.filter(wanted) }))
      .filter((level) => level.spells.length > 0);
  return sources
    .map((source) => ({
      source,
      chosen: isChosenFrom(source),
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
