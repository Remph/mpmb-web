// The form for a monster of the game master's own (the second way to add one, after pasting; DM view mock round 1).
// The form lists a monster's lines one under the other, each with the box it goes in, instead of box by box: adding a
// line is one button, and moving one to another box is one choice. These helpers turn the boxes into lines and back.
import { DEFENCES, GROUP_KINDS, averageOf, plainDice } from './monster.ts';
import type { Defence, Group, GroupKind } from './monster.ts';
import type { MonsterData } from './parse.ts';

/** One line of the form: the box it goes in ("actions", or "other:Mill Sprites"), its name and text. */
export interface FormRow {
  box: string;
  name: string;
  text: string;
}

/** The key of a box: its kind, or "other:" and its own heading. */
export const boxKey = (group: Pick<Group, 'kind' | 'title'>): string =>
  group.kind === 'other' ? `other:${group.title ?? ''}` : group.kind;

const OTHER = 'other:';

/** The lines of a monster's boxes, in order. */
export const rowsOf = (groups: Group[]): FormRow[] =>
  groups.flatMap((group) => group.entries.map((entry) => ({ box: boxKey(group), ...entry })));

/**
 * The boxes from the lines: the template's boxes in their order, then the monster's own in the order first used.
 * Empty lines are left out, and so is a box with none. `uses`: legendary actions a round.
 */
export function groupsOf(rows: FormRow[], uses: number | null): Group[] {
  const filled = rows
    .map((row) => ({ ...row, name: row.name.trim(), text: row.text.trim() }))
    .filter((row) => row.name || row.text);
  const keys = [...new Set(filled.map((row) => row.box))];
  const known = GROUP_KINDS.filter((kind) => kind !== 'other' && keys.includes(kind));
  const own = keys.filter((key) => key.startsWith(OTHER));
  return [...known, ...own].map((key): Group => {
    const entries = filled.filter((row) => row.box === key).map(({ name, text }) => ({ name, text }));
    if (key.startsWith(OTHER)) return { kind: 'other', title: key.slice(OTHER.length), entries };
    const kind = key as GroupKind;
    return kind === 'legendary' && uses ? { kind, uses, entries } : { kind, entries };
  });
}

/**
 * Hit points typed in one field: a number ("68"), dice ("8d10+24" or "8W10+24", the average worked out), or both
 * ("68 (8d10+24)").
 * Groups: the number, the dice.
 * Matches "68", "8d10+24" and "68 (8d10+24)"; doesn't match "lots".
 * Try it: https://regex101.com/?regex=%5E(%3F%3A(%5Cd%2B)%5Cs*)%3F(%3F%3A%5C(%3F%5Cs*(%5Cd%2Bd%5Cd%2B(%3F%3A%5Cs*%5B%2B%E2%88%92-%5D%5Cs*%5Cd%2B)%3F)%5Cs*%5C)%3F)%3F%24&testString=68%20(8d10%2B24)
 */
const HP_FIELD = /^(?:(\d+)\s*)?(?:\(?\s*(\d+[dw]\d+(?:\s*[+−-]\s*\d+)?)\s*\)?)?$/i;

/**
 * Spaces inside dice, dropped: "8d10 + 24" is "8d10+24".
 * Matches " " in "8d10 + 24"; doesn't match anything in "8d10+24".
 * Try it: https://regex101.com/?regex=%5Cs%2B&flags=g&testString=8d10%20%2B%2024
 */
const SPACES = /\s+/g;

/** The hit points a field holds: the number (or the dice's average) and the dice; null and '' when unclear. */
export function hpFrom(field: string): { hp: number | null; hpDice: string } {
  const match = HP_FIELD.exec(field.trim());
  if (!match || (!match[1] && !match[2])) return { hp: null, hpDice: '' };
  const hpDice = plainDice(match[2] ?? '')
    .replace(SPACES, '')
    .replace('−', '-');
  const hp = match[1] ? Number(match[1]) : averageOf(hpDice);
  return { hp, hpDice };
}

/** The field's text for hit points: "68 (8d10+24)", "68", "8d10+24" or empty. */
export function hpField(hp: number | null, hpDice: string): string {
  if (hp !== null && hpDice) return `${hp} (${hpDice})`;
  return hp !== null ? String(hp) : hpDice;
}

/**
 * A whole number typed in a field, with or without a sign ("+3", "−1", "16"); null when empty or not a number.
 * Matches "+3", "−1" and "16"; doesn't match "3a" or "".
 * Try it: https://regex101.com/?regex=%5E%5B%2B%E2%88%92-%5D%3F%5Cd%2B%24&testString=%E2%88%921
 */
const WHOLE = /^[+−-]?\d+$/;

export function numberFrom(field: string): number | null {
  const trimmed = field.trim();
  return WHOLE.test(trimmed) ? Number(trimmed.replace('−', '-')) : null;
}

/** The form's fields, all as typed: numbers are read when the monster is made from them. */
export interface FormState {
  name: string;
  kind: string;
  cr: string;
  ac: string;
  hp: string;
  speed: string;
  initiative: string;
  scores: string[];
  saves: string[];
  defences: Record<Defence, string>;
  notes: string;
  uses: string;
  rows: FormRow[];
}

const field = (n: number | null): string => (n === null ? '' : String(n));

/** The form filled in from a monster (the text box's, when the form is opened). */
export function formFromData(data: MonsterData): FormState {
  const legendary = data.groups.find((g) => g.kind === 'legendary');
  return {
    name: data.name,
    kind: data.kind,
    cr: data.cr,
    ac: field(data.ac),
    hp: hpField(data.hp, data.hpDice),
    speed: data.speed,
    initiative: field(data.initiative),
    scores: data.scores.map(field),
    saves: data.saves.map(field),
    defences: Object.fromEntries(DEFENCES.map((key) => [key, data.defences[key] ?? ''])) as Record<Defence, string>,
    notes: data.notes.join('\n'),
    uses: field(legendary?.uses ?? null),
    rows: rowsOf(data.groups),
  };
}

/** The monster the form describes. */
export function dataFromForm(form: FormState): MonsterData {
  return {
    name: form.name.trim(),
    kind: form.kind.trim(),
    cr: form.cr.trim(),
    ac: numberFrom(form.ac),
    ...hpFrom(form.hp),
    speed: form.speed.trim(),
    initiative: numberFrom(form.initiative),
    scores: form.scores.map(numberFrom),
    saves: form.saves.map(numberFrom),
    defences: Object.fromEntries(
      DEFENCES.filter((key) => form.defences[key].trim()).map((key) => [key, form.defences[key].trim()]),
    ),
    notes: form.notes
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    groups: groupsOf(form.rows, numberFrom(form.uses)),
  };
}
