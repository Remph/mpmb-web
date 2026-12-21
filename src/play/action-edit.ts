// The Actions card's Edit mode: remove or rename the action rows MPMB can't explain, add the player's own, and hide
// rows MPMB filled from a feature.
//
// The sheet's Action, Bonus Action and Reaction rows are plain text boxes. A row the player (or an older sheet) typed
// has no source, so the card has no rule text for it and nothing else ever clears it: emptying the box removes it.
// A row MPMB filled carries its source (actions.ts, `sourcesOf`), and MPMB writes it again whenever it applies the
// feature again (a level-up, a new subclass), so removing it from the sheet would not last. Those are hidden by the
// app instead: a list next to the character (CharacterHomebrew.hiddenActions), never written into the PDF.
import type { Step } from '../session.svelte.ts';
import type { FieldViews } from '../worker/views.ts';
import { actionItem, BASIC, sourcesOf } from './actions.ts';
import type { ActionItem } from './actions.ts';
import { rows, valueOf } from './read.ts';

export type ActionKind = 'action' | 'bonus' | 'reaction';

/** The sheet's field name before the row number, by kind. */
export const KIND_FIELD: Record<ActionKind, string> = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction' };

/** One filled row, as the Edit mode lists it. */
export interface ActionRow {
  /** The sheet field: "Reaction 2". */
  field: string;
  text: string;
  /** Where MPMB says the row comes from; empty for a row the player typed. */
  from: string[];
}

export interface KindRows {
  kind: ActionKind;
  rows: ActionRow[];
  /** The first empty row, for "+ Own", or null when the sheet has none left. */
  empty: string | null;
}

/**
 * A row that holds only the basic actions every creature has ("Attack / Magic / Utilize", "Opportunity Attack"):
 * MPMB writes those on every sheet, and the card folds them away, so the Edit mode leaves them alone.
 */
function onlyBasic(text: string): boolean {
  return text.split(' / ').every((part) => {
    const item = actionItem(part);
    return !item.note && BASIC.has(item.name);
  });
}

/** The filled rows of each kind (the basic ones aside) and the first empty row. */
export function readActionRows(fields: FieldViews): KindRows[] {
  return (Object.keys(KIND_FIELD) as ActionKind[]).map((kind) => {
    const fieldsOfKind = rows(fields, `${KIND_FIELD[kind]} `).map((n) => `${KIND_FIELD[kind]} ${n}`);
    const filled: ActionRow[] = [];
    let empty: string | null = null;
    fieldsOfKind.forEach((field) => {
      const text = valueOf(fields, field);
      if (!text) {
        empty ??= field;
        return;
      }
      if (onlyBasic(text)) return;
      filled.push({ field, text, from: sourcesOf(fields[field]?.submitName, text) });
    });
    return { kind, rows: filled, empty };
  });
}

/** The steps that rename a typed row; an empty name is a removal (`clearPress`), so it gives none. */
export function renameSteps(fields: FieldViews, field: string, typed: string): Step[] {
  const text = typed.trim();
  return !text || text === valueOf(fields, field) ? [] : [{ edit: field, text }];
}

/**
 * The press that removes a typed row: "Clear item" in the menu of the row's button, as in the PDF. Emptying the box
 * alone would leave the row's submitName behind, and a row typed over one MPMB filled still holds that action's name
 * there: MPMB's AddAction would then take the empty row for the action it already has and never write it again.
 */
export function clearPress(field: string): { field: string; answer: string } {
  return { field: `Button.${field}`, answer: 'action#clear' };
}

/** A hidden row, by kind and its text as MPMB wrote it ("Divine Sense (Channel Divinity)"). */
export interface HiddenAction {
  kind: ActionKind;
  text: string;
}

/** Name and note in one key, case aside, as the card merges the same action from two rows. */
const keyOf = (item: Pick<ActionItem, 'name' | 'note'>): string => `${item.name}\n${item.note}`.toLowerCase();

/** Whether the card leaves this action out. */
export function isHidden(hidden: HiddenAction[], kind: ActionKind, item: Pick<ActionItem, 'name' | 'note'>): boolean {
  const key = keyOf(item);
  return hidden.some((h) => h.kind === kind && keyOf(actionItem(h.text)) === key);
}

/** The list with a row hidden, or shown again. */
export function withHidden(hidden: HiddenAction[], kind: ActionKind, text: string, hide: boolean): HiddenAction[] {
  const key = keyOf(actionItem(text));
  const rest = hidden.filter((h) => !(h.kind === kind && keyOf(actionItem(h.text)) === key));
  return hide ? [...rest, { kind, text }] : rest;
}

const KINDS = new Set<string>(Object.keys(KIND_FIELD));

/** The stored list, checked: anything that isn't a hidden row (an older or broken value) is dropped. */
export function readHidden(value: unknown): HiddenAction[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): HiddenAction[] => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { kind, text } = entry as Record<string, unknown>;
    return typeof kind === 'string' && KINDS.has(kind) && typeof text === 'string' && text.trim()
      ? [{ kind: kind as ActionKind, text }]
      : [];
  });
}
