// What the page needs to draw each field, and which of those changed since the page last heard. The
// worker sends only the changes after every action: a whole sheet is 4,345 fields, most of which
// one edit leaves alone. A field changes in many ways (value, Format text, hidden, read-only,
// tooltip, colours, size), so the views are compared as a whole instead of tracking each setter. That takes far
// longer than the edit itself, so commands that only read skip it (ONLY_READ), and a field's JSON is kept to
// compare with: only a field that changed is copied.
import type { SheetDocument } from '../engine/document.ts';
import type { FieldState } from '../engine/field.ts';
import type { PdfFieldType, Widget } from '../engine/types.ts';
import type { Command } from './protocol.ts';

export interface FieldView {
  type: PdfFieldType;
  value: string | string[];
  /** The text to show where a Format script made one ("+3" for a modifier stored as 3). */
  text?: string;
  /** Field flags (/Ff): read-only, multiline, combo and so on. */
  flags: number;
  widgets: Widget[];
  /** The tooltip. */
  userName?: string;
  /**
   * Acrobat's submitName, only where MPMB marks a choice there ("Soldier (background)_#_A Gaming Set_#_1-1",
   * SetProf for languages and tools) or where an action came from ("Conjure/Bond Pact Weapon#!#Warlock:
   * Pact of the Blade", AddAction), and "hide" on a magic item's Attuned box for an item that needs no
   * attunement. Other fields keep large toSource data in it, which the page doesn't need.
   */
  submitName?: string;
  options?: (string | [string, string])[];
  maxLen?: number;
  /** Colours and fonts the scripts set (Acrobat colour arrays). */
  style: Record<string, unknown>;
}

export type FieldViews = Record<string, FieldView>;

/** MPMB's submitName on a magic item's Attuned box when the item needs no attunement (How(...) == "hide"). */
export const NO_ATTUNEMENT = 'hide';

/** What the page sees of a field, made of the engine's own objects: copied before it leaves this file. */
function liveView(state: FieldState): FieldView {
  const { def } = state;
  const view: FieldView = {
    type: def.type,
    value: state.value,
    flags: def.flags,
    widgets: def.widgets,
    style: state.style,
  };
  if (state.formatted !== undefined) view.text = state.formatted;
  if (def.userName !== undefined) view.userName = def.userName;
  const mark = def.submitName;
  if (mark?.includes('_#_') || mark?.includes('#!#') || mark === NO_ATTUNEMENT) view.submitName = mark;
  if (def.options !== undefined) view.options = def.options;
  if (def.maxLen !== undefined) view.maxLen = def.maxLen;
  return view;
}

export function viewsOf(doc: SheetDocument): FieldViews {
  const views: FieldViews = {};
  doc.states.forEach((state, name) => {
    // A deep copy: the engine keeps changing its state objects, the view must not change with them.
    views[name] = structuredClone(liveView(state));
  });
  return views;
}

/**
 * The commands that change nothing on the sheet, so no field has to be compared after them. A command missing here
 * only costs time; one that writes a field and is listed leaves the page with the old value until the next change.
 * `spells` is not here: it only asks, but it runs MPMB's own spell dialogs, and on some characters MPMB works out spell
 * save DCs and attack bonuses again on the way.
 */
export const ONLY_READ: ReadonlySet<Command['type']> = new Set<Command['type']>([
  'save',
  'addOns',
  'builder',
  'scriptFiles',
  'companionOptions',
  'wildShapeOptions',
  'magicItem',
  'similarMagicItem',
  'scriptItems',
  'values',
  'prepared',
  'exportPdf',
]);

/** The fields as the page last heard of them. */
export class ShownViews {
  /** Copies, so they still show the sheet from before a command while it runs. */
  readonly views: FieldViews = {};
  /** Each view's JSON, to compare the next one with. */
  private readonly texts = new Map<string, string>();

  /** The fields that are new or look different since the last time, and the names of fields that are gone. */
  update(doc: SheetDocument): { changed: FieldViews; removed: string[] } {
    const changed: FieldViews = {};
    doc.states.forEach((state, name) => {
      const view = liveView(state);
      const text = JSON.stringify(view);
      if (this.texts.get(name) === text) return;
      this.texts.set(name, text);
      changed[name] = structuredClone(view);
    });
    Object.assign(this.views, changed);
    const removed = Object.keys(this.views).filter((name) => !doc.states.has(name));
    removed.forEach((name) => {
      delete this.views[name];
      this.texts.delete(name);
    });
    return { changed, removed };
  }
}
