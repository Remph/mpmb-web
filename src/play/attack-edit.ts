// The Attacks card's Edit mode (session notes 2026-12-16, notes 3 and 4; Remph picked "B: an Edit button on the
// Attacks card"): change the order of the attack rows, and type a row's name, to hit and damage by hand.
//
// MPMB keeps working the rows out. A typed to hit or damage is not written over MPMB's number (its next
// recalculation would undo that): the app works out how far the typed number is from MPMB's and puts the
// difference into the row's blue boxes (the PDF's "Attack Mods", see attack-setup.ts), which MPMB adds on top.
// So a level-up or a new ability score still counts, the PDF holds the same, and Acrobat shows the same.
//
// The order is MPMB's own: its attack row menu (the button in front of each row, "Attack.Button.N") has
// "Move up" and "Move down", which swap every field of the two rows, blue boxes and colour included.
import { weaponRows } from '../build/gear.ts';
import { parseFormula } from '../dice/dice.ts';
import type { Step } from '../session.svelte.ts';
import type { FieldViews } from '../worker/views.ts';
import { bonusSteps, readBonuses } from './attack-setup.ts';
import type { SetupChoice } from './attack-setup.ts';
import { shown, valueOf } from './read.ts';

export const nameField = (row: number): string => `Attack.${row}.Weapon Selection`;
export const dieField = (row: number): string => `BlueText.Attack.${row}.Damage Die`;
/** The button in front of each row that opens MPMB's attack row menu. */
export const rowButton = (row: number): string => `Attack.Button.${row}`;
/** MPMB's cReturn for "Move up" / "Move down" in that menu (MakeAttackLineMenu_AttackLineOptions). */
export const moveAnswer = (dir: 'up' | 'down'): string => `attack#${dir}`;

/** The steps that rename a row; MPMB then looks the new name up (a name it doesn't know stays as typed). */
export function nameSteps(fields: FieldViews, row: number, typed: string): Step[] {
  const name = typed.trim();
  if (!name || name === valueOf(fields, nameField(row))) return [];
  return [{ edit: nameField(row), text: name }];
}

/** The number in MPMB's to hit ("+8" -> 8, "DC 14" -> 14), or null when the row has none. */
function numberIn(text: string): number | null {
  // A to hit or DC, spaces taken out: "+8", "-1", "9", "dc14" (MPMB's "DC 14") match; "1d8", "Int" don't. Try it:
  // https://regex101.com/?regex=%5E%28%3F%3Adc%5Cs%2A%29%3F%28%5B%2B-%5D%3F%5Cd%2B%29%24&testString=%2B8
  const match = /^(?:dc\s*)?([+-]?\d+)$/i.exec(text.replaceAll('−', '-').replaceAll(' ', '').trim());
  return match ? Number(match[1]) : null;
}

/**
 * A blue box's value with `diff` added: "" + 1 -> "1", "2" + 1 -> "3", "Int" + 1 -> "Int+1", "Cha+1" - 1 ->
 * "Cha". MPMB reads a number, an ability or both ("Cha+1"), so an ability the player put there stays.
 */
export function addTo(bonus: string, diff: number): string {
  const text = bonus.replaceAll(' ', '');
  // A head (an ability, maybe empty) and a number at the end: "Cha+1" -> "Cha", "+1"; "2" -> "", "2"; "Int" ->
  // "Int", none. Matches any text; "1+" keeps "1+" as its head. Try it:
  // https://regex101.com/?regex=%5E%28.%2A%3F%29%28%5B%2B-%5D%3F%5Cd%2B%29%3F%24&testString=Cha%2B1
  const tail = /^(.*?)([+-]?\d+)?$/.exec(text);
  const head = tail?.[1] ?? '';
  const sum = Number(tail?.[2] ?? 0) + diff;
  if (!head) return sum === 0 ? '' : String(sum);
  if (sum === 0) return head;
  return `${head}${sum > 0 ? '+' : ''}${sum}`;
}

/** Why a typed value can't be used; the field then shows MPMB's number again. */
export type EditProblem = 'number' | 'damage' | null;

/**
 * The steps for a typed to hit (or DC): the difference to MPMB's number goes into the blue to-hit box.
 * "9", "+9", "DC 15" all work; anything else is a problem and changes nothing.
 */
export function hitSteps(fields: FieldViews, row: number, typed: string): { steps: Step[]; problem: EditProblem } {
  const now = numberIn(shown(fields, `Attack.${row}.To Hit`));
  const wanted = numberIn(typed);
  if (wanted === null || now === null) return { steps: [], problem: typed.trim() === '' ? null : 'number' };
  if (wanted === now) return { steps: [], problem: null };
  const { hit } = readBonuses(fields, row);
  return { steps: bonusSteps(fields, row, { hit: addTo(hit, wanted - now) }), problem: null };
}

/** "1d10+4" -> dice "1d10", flat 4; "2d6" -> flat 0; "1d8/1d8+5" (Green-Flame Blade) -> "1d8/1d8", 5. */
export function splitDamage(text: string): { dice: string; flat: number } | null {
  const compact = text.replaceAll('−', '-').replaceAll(' ', '').toLowerCase();
  // Dice joined by "+" or "/", then a number: "1d10+4", "2d6", "1d8/1d8+5", "+3" match; "Special", "1d6 fire" don't.
  // Try it: https://regex101.com/?regex=%5E%28%28%3F%3A%5Cd%2Ad%5Cd%2B%29%28%3F%3A%5B%2B%2F%5D%5Cd%2Ad%5Cd%2B%29%2A%29%3F%28%5B%2B-%5D%5Cd%2B%29%3F%24&testString=1d8%2F1d8%2B5
  const match = /^((?:\d*d\d+)(?:[+/]\d*d\d+)*)?([+-]\d+)?$/.exec(compact);
  if (!match || (!match[1] && !match[2])) return null;
  return { dice: match[1] ?? '', flat: Number(match[2] ?? 0) };
}

/**
 * The steps for a typed damage ("2d6+4"): new dice go into the blue Damage Die box, a new flat part's difference
 * to MPMB's into the blue damage box. A damage MPMB writes as words ("Special") can't be typed over.
 */
export function damageSteps(fields: FieldViews, row: number, typed: string): { steps: Step[]; problem: EditProblem } {
  if (typed.trim() === '') return { steps: [], problem: null };
  // A row without damage yet (an own attack) starts from nothing.
  const text = shown(fields, `Attack.${row}.Damage`).trim();
  const now = text === '' ? { dice: '', flat: 0 } : splitDamage(text);
  const wanted = splitDamage(typed);
  // The dice card must be able to roll it too.
  if (!now || !wanted || (wanted.dice && !parseFormula(wanted.dice))) return { steps: [], problem: 'damage' };
  const steps: Step[] = [];
  if (wanted.dice && wanted.dice !== now.dice) steps.push({ edit: dieField(row), text: wanted.dice });
  if (wanted.flat !== now.flat) {
    const { damage } = readBonuses(fields, row);
    steps.push(...bonusSteps(fields, row, { damage: addTo(damage, wanted.flat - now.flat) }));
  }
  return { steps, problem: null };
}

/** Whether the row's damage can be typed: MPMB wrote dice and a number, not words. */
export const damageTypable = (fields: FieldViews, row: number): boolean => {
  const damage = shown(fields, `Attack.${row}.Damage`).trim();
  return damage === '' || splitDamage(damage) !== null;
};

/** The rows a move goes through, `from` first: 5 -> 2 is [5, 4, 3]. */
const passed = (from: number, to: number): number[] =>
  Array.from({ length: Math.abs(to - from) }, (_, i) => (to < from ? from - i : from + i));

/**
 * The presses of MPMB's Move up/down that bring row `from` to row `to`. MPMB swaps with the very next row, so a
 * move past empty rows (the list shows only filled ones) takes one press per row in between.
 */
export function movePresses(from: number, to: number): { field: string; answer: string }[] {
  const answer = moveAnswer(to < from ? 'up' : 'down');
  return passed(from, to).map((row) => ({ field: rowButton(row), answer }));
}

/**
 * The player's proficiency and ability choices after the same presses: each swap takes a row's choice along,
 * or MPMB's next recalculation would put another weapon's choice on it (attack-setup.ts). The moved row lands
 * on `to`, and every row it passed shifts one place towards `from`.
 */
export function movedChoices(choices: SetupChoice[], from: number, to: number): SetupChoice[] {
  const shift = to < from ? 1 : -1;
  const between = new Set(passed(from, to).slice(1).concat(to));
  const rowAfter = (row: number): number => {
    if (row === from) return to;
    return between.has(row) ? row + shift : row;
  };
  return choices.map((c) => ({ ...c, row: rowAfter(c.row) })).sort((a, b) => a.row - b.row);
}

/** The first attack row without a weapon, for "+ Own attack"; null when all of them are in use. */
export function firstEmptyRow(fields: FieldViews): number | null {
  return weaponRows(fields).find((row) => valueOf(fields, nameField(row)) === '') ?? null;
}
