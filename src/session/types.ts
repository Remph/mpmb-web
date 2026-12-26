// What the session shows and takes (session.svelte.ts): the open character, the notes and the steps of a change.
import type { ScriptFile } from '../engine/add-ons.ts';
import { FF } from '../engine/types.ts';
import type { SheetImages } from '../engine/types.ts';
import type { CharacterMeta } from '../store/characters.ts';
import type { FieldViews } from '../worker/views.ts';
import type { MenuNode } from '../worker/protocol.ts';

/** A script file another character in this browser carries, with that character's name. */
export interface OtherScript extends ScriptFile {
  owner: string;
}

/** A line under the list: what an import or restore did. */
export interface Note {
  id: number;
  /** `info`: something to know that isn't a failure (the character is open in another tab). */
  kind: 'busy' | 'ok' | 'error' | 'info';
  text: string;
  /** A button at the end of the line: the way out of what it says. */
  action?: { label: string; run: () => void };
  /** Stays when other notes are cleared, until the page reloads (the database went to a newer tab). */
  keep?: boolean;
}

/**
 * Whether the open character takes no changes: still opening, failed (until reopened), open in another
 * tab that took it over (`elsewhere`; see store/tab-lock.ts), or open on another of the player's devices
 * (`readonly`: shown, but that device saves it; see sync/sync.svelte.ts).
 */
export const readOnly = (status: OpenCharacter['status']): boolean =>
  status === 'opening' || status === 'error' || status === 'elsewhere' || status === 'readonly';

export interface OpenCharacter {
  meta: CharacterMeta;
  /** The fields as the engine shows them (value and Format text). */
  fields: FieldViews;
  /** Whether the saved copy holds spells: what the page goes by until the engine has filled in `fields`. */
  savedSpells: boolean;
  menu: MenuNode[];
  status: 'opening' | 'working' | 'saving' | 'saved' | 'error' | 'elsewhere' | 'readonly';
  /** The portrait and organisation symbol. */
  images: SheetImages;
}

/**
 * One change the play view makes on the sheet: type into a field, or click a check box or button
 * (`shift`: with Shift held, which opens a spell row's own menu in MPMB; `newRow`: a spell level's "+ Row"
 * there, see newSpellRow in engine/spells.ts), or pick an entry of the menu a button opens (`answer`) so that the sheet
 * shows a field (`toShow`). Such an entry turns the field on and off again, so it isn't picked once the field shows.
 */
export type Step =
  /** cancelable: a pop-up the player cancels while MPMB applies the text cancels the edit (Engine.edit). */
  | { edit: string; text: string; cancelable?: boolean }
  /** menuTitle: the title for a menu of MPMB's that the click opens (MPMB's menus have none). */
  | { click: string; shift?: boolean; newRow?: boolean; menuTitle?: string }
  | { click: string; answer: string; toShow: string };

/**
 * Steps that count from MPMB's own numbers (a typed to hit is MPMB's plus a bonus): worked out from the fields as they
 * are once every change before them is made.
 */
export type StepsFrom = (fields: FieldViews) => Step[];

/** The field a step types into or clicks. */
export const fieldOf = (step: Step): string => ('edit' in step ? step.edit : step.click);

/**
 * The fields as they will be once the worker made these steps. The page shows them at once, so the
 * next tap reads the new state: five quick taps on "−" count five, not one. The worker's own update
 * replaces them a moment later (with whatever MPMB's scripts changed besides).
 */
export function expected(fields: FieldViews, steps: Step[]): FieldViews {
  const next = { ...fields };
  steps.forEach((step) => {
    const name = fieldOf(step);
    const view = next[name];
    // A push button (MPMB's row menus) only runs its script; the worker reports what that changed.
    if (!view || ('click' in step && (view.flags & FF.pushButton || 'answer' in step || step.shift || step.newRow)))
      return;
    // A click toggles a check box between "Off" and the value its widget has when on.
    const on = view.widgets[0]?.on ?? 'Yes';
    const value = 'edit' in step ? step.text : view.value === 'Off' || view.value === '' ? on : 'Off';
    next[name] = { ...view, value, text: undefined };
  });
  return next;
}
