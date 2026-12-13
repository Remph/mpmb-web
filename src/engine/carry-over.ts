// Moving a saved character to a newer MPMB sheet whose form is the same as its own: the character's saved
// changes go onto the new blank sheet as they are, without MPMB's "Import from another sheet".
//
// Why: MPMB's import builds the character again from its race, background, classes and feats, so whatever
// the player changed by hand after the automation is lost or moved. A group character (2026-12-13) had
// swapped its background's Alert feat for Lucky: the import added Alert back, which moved every feat down a
// row and raised initiative; it also set the background's lifestyle again and read a species attack before
// the species was known, so the attack lost its DC and range. Even an update onto the same version did all
// that. When a release keeps every field (v24.2.0 to v24.2.1 changed only version texts), nothing needs the
// import: the character's changes against its old blank sheet apply to the new blank sheet just the same.
// Releases that change the form still go through the import (import-sheet.ts), which knows MPMB's renamed
// fields (decision 2026-11-04; carry-over picked by Remph, 2026-12-13).
import type { CharacterData } from './sheet-data.ts';
import type { Bookmark, FieldDef, SheetSnapshot } from './types.ts';

/**
 * What a release may change in a field and still count as the same form: the texts. MPMB writes its version
 * into some fields ("… Record Sheet v24.2.1"), and the rich text of a few labels names the Acrobat that saved
 * the blank PDF. A character keeps its own value wherever it changed one (see carryOver).
 */
const TEXT_KEYS = new Set<keyof FieldDef>(['value', 'defaultValue', 'richValue']);

/** A field without its texts, to compare the form. */
const formOf = (def: FieldDef): string =>
  JSON.stringify(Object.entries(def).filter(([key]) => !TEXT_KEYS.has(key as keyof FieldDef)));

/** The bookmarks' shape and scripts, without their names (one names the sheet's version). */
const outlineForm = (outline: Bookmark[]): unknown =>
  outline.map(({ name: _name, children, ...rest }) => ({ ...rest, children: outlineForm(children) }));

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Whether two blank sheets have the same form: the same fields in the same order, with the same type, flags,
 * widgets, scripts, choices and tooltips, the same templates, calculation order, pages and bookmarks. Only
 * texts may differ. MPMB's scripts may differ too: a release that keeps the form keeps what its scripts store
 * in the sheet's fields (the `*.Stringified` fields), as the scripts of one PDF do between two openings.
 */
export function sameForm(older: SheetSnapshot, newer: SheetSnapshot): boolean {
  const olderNames = Object.keys(older.fields);
  const newerNames = Object.keys(newer.fields);
  if (!same(olderNames, newerNames)) return false;
  if (older.numPages !== newer.numPages) return false;
  if (!same(older.calcOrder, newer.calcOrder) || !same(older.templates, newer.templates)) return false;
  if (!same(outlineForm(older.outline), outlineForm(newer.outline))) return false;
  return olderNames.every((name) => {
    const a = older.fields[name];
    const b = newer.fields[name];
    return a !== undefined && b !== undefined && formOf(a) === formOf(b);
  });
}

/**
 * The bookmark names the newer sheet changed, older name to newer name ("Get Latest Version (current:
 * v24.2.0)" to "… v24.2.1"). The outlines have the same shape (sameForm), so they are walked side by side.
 */
function renamedBookmarks(older: Bookmark[], newer: Bookmark[], into = new Map<string, string>()): Map<string, string> {
  older.forEach((bookmark, i) => {
    const other = newer[i];
    if (!other) return;
    if (bookmark.name !== other.name) into.set(bookmark.name, other.name);
    renamedBookmarks(bookmark.children, other.children, into);
  });
  return into;
}

function renameBookmarks(outline: Bookmark[], names: Map<string, string>): Bookmark[] {
  return outline.map((bookmark) => ({
    ...bookmark,
    name: names.get(bookmark.name) ?? bookmark.name,
    children: renameBookmarks(bookmark.children, names),
  }));
}

/**
 * The character, saved against the older blank sheet, as a character of the newer one (same form, see
 * sameForm). Its fields are stored as changes against the blank sheet (sheet-data.ts), so they stay as they
 * are: what the player changed stays theirs, and every text they never changed (the version lines) comes from
 * the newer sheet. The document info is the newer sheet's, so the app and MPMB's scripts see the new version.
 * A saved outline (MPMB adds bookmarks for added pages) gets the newer sheet's bookmark names.
 */
export function carryOver(data: CharacterData, older: SheetSnapshot, newer: SheetSnapshot): CharacterData {
  const carried: CharacterData = { ...data, info: { ...data.info, ...newer.info } };
  if (data.outline) carried.outline = renameBookmarks(data.outline, renamedBookmarks(older.outline, newer.outline));
  return carried;
}
