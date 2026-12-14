// MPMB's Colorful Letter and Printer Friendly sheets (sheet-types.ts): a character moves between them and the Colorful A4 sheet
// the app runs on with MPMB's own "Import from another sheet", as the workers do for an imported Printer
// Friendly PDF (`importPdf` + `migrate`) and for Fill MPMB PDF on a Printer Friendly blank (`migrate` with
// `onto`). The sheets' data in test/sheets/ comes from MPMB's blank v24.2.1 PDFs (tools/extract-sheet.ts);
// the app itself ships none of it: a PDF brings its own form.
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Engine } from '../src/engine/engine.ts';
import { ImportHost, importSheet, quietSheet, remakeSkippedSpellSheets } from '../src/engine/import-sheet.ts';
import type { PackedSheet } from '../src/engine/sheet-data.ts';
import { unpackSheet } from '../src/engine/sheet-data.ts';
import { SHEET_ID } from '../src/engine/sheet-id.ts';
import { OTHER_SHEET_TYPES, isKnownSheetType, isOtherSheetType } from '../src/engine/sheet-types.ts';
import { blankSheet } from '../src/engine/sheet.ts';
import { generateSpellSheets, preparedSpells, tickPrepared } from '../src/engine/spells.ts';
import { serveDocument, sourceDocument } from '../src/engine/source-doc.ts';
import type { SourceReply, SourceRequest } from '../src/engine/source-doc.ts';
import type { SheetSnapshot } from '../src/engine/types.ts';
import { readSpells } from '../src/play/spells.ts';
import { viewsOf } from '../src/worker/views.ts';
import { openSheet, referenceSheet } from './characters.ts';
import type { ReferenceCharacter } from './characters.ts';
import { ScriptedHost } from './hosts.ts';

/** Three engines on MPMB's scripts and two imports take a while. */
const SLOW = 180_000;

const SHEET_FILES: Record<(typeof OTHER_SHEET_TYPES)[number], string> = {
  'Colorful - Letter': 'colorful-letter.json',
  'Printer Friendly': 'printer-friendly.json',
  'Printer Friendly - Redesign': 'printer-friendly-redesign.json',
};

function otherBlank(type: (typeof OTHER_SHEET_TYPES)[number]): SheetSnapshot {
  const text = fs.readFileSync(new URL(`sheets/${SHEET_FILES[type]}`, import.meta.url), 'utf8');
  return unpackSheet(JSON.parse(text) as PackedSheet);
}

/**
 * The character `from` holds, imported onto `onto` through JSON both ways, as between two workers; then the
 * spell sheets MPMB left out made again and the prepared spells ticked again, as the worker's `migrate` does.
 * The host presses OK in MPMB's spell dialogs as they are.
 */
function move(from: Engine, onto: SheetSnapshot): { engine: Engine; summary: string | null; remade: boolean } {
  const host = new ImportHost(new ScriptedHost());
  const engine = openSheet(quietSheet(onto), host);
  const serve = serveDocument(from.tools.realm.global, from.tools.copy);
  const link = (request: SourceRequest): SourceReply =>
    JSON.parse(JSON.stringify(serve(JSON.parse(JSON.stringify(request)) as SourceRequest))) as SourceReply;
  const summary = importSheet(engine, sourceDocument(engine.tools, link), host);
  const remade = remakeSkippedSpellSheets(engine, summary, () => generateSpellSheets(engine));
  tickPrepared(engine, new Set(preparedSpells(viewsOf(from.doc))));
  return { engine, summary, remade };
}

/** What a player checks first: the values that make the character, as the sheet shows them. */
const KEY_FIELDS = [
  'PC Name',
  'Class and Levels',
  'Race',
  'Background',
  'HP Max',
  'AC',
  'Str',
  'Dex',
  'Con',
  'Int',
  'Wis',
  'Cha',
];
const keyValues = (engine: Engine): Record<string, string> =>
  Object.fromEntries(KEY_FIELDS.map((name) => [name, String(engine.doc.states.get(name)?.value ?? '')]));

/** Each spell source with its spells, by key: what stays the same across a new spell sheet. */
const spellsOf = (engine: Engine): Record<string, string[]> =>
  Object.fromEntries(
    readSpells(viewsOf(engine.doc)).map((source) => [
      source.key,
      source.levels.flatMap((level) => level.spells.map((spell) => spell.key)).sort(),
    ]),
  );

describe('sheet types', () => {
  test('the app runs on Colorful A4 and moves characters to and from the two Printer Friendly sheets', () => {
    expect(isKnownSheetType(SHEET_ID.type)).toBe(true);
    expect(isOtherSheetType(SHEET_ID.type)).toBe(false);
    OTHER_SHEET_TYPES.forEach((type) => {
      expect(isOtherSheetType(type)).toBe(true);
      expect(otherBlank(type).info.SheetType).toBe(type);
      expect(otherBlank(type).info.SheetVersion).toBe(SHEET_ID.version);
    });
    expect(isKnownSheetType('Colorful - Legal')).toBe(false);
    expect(isKnownSheetType(undefined)).toBe(false);
  });
});

describe.each(OTHER_SHEET_TYPES)('the %s sheet', (type) => {
  test.each(['paladin8-warlock2', 'wizard10-evoker'] as ReferenceCharacter[])(
    '%s goes onto it and comes back with the same character and spells',
    (name) => {
      const original = openSheet(referenceSheet(name));
      const there = move(original, otherBlank(type));
      expect(there.engine.stats.errors).toEqual([]);
      expect(there.summary).toContain(`not '${type}'`);
      expect(there.engine.snapshot().info.SheetType).toBe(type);
      expect(keyValues(there.engine)).toEqual(keyValues(original));

      const back = move(there.engine, blankSheet());
      expect(back.engine.stats.errors).toEqual([]);
      expect(back.engine.snapshot().info.SheetType).toBe(SHEET_ID.type);
      expect(keyValues(back.engine)).toEqual(keyValues(original));
      // The wizard's spell sheet is longer than a page: MPMB's import leaves it out between sheet types,
      // and the app makes it again from the same spell choices, both ways.
      expect(there.remade).toBe(name === 'wizard10-evoker');
      expect(back.remade).toBe(name === 'wizard10-evoker');
      expect(spellsOf(back.engine)).toEqual(spellsOf(original));
      expect(Object.keys(spellsOf(back.engine)).length).toBeGreaterThan(0);
      // MPMB's import drops ticks between sheet types (7 of the paladin's 14); the app ticks them again.
      expect(preparedSpells(viewsOf(there.engine.doc))).toEqual(preparedSpells(viewsOf(original.doc)));
      expect(preparedSpells(viewsOf(back.engine.doc))).toEqual(preparedSpells(viewsOf(original.doc)));
    },
    SLOW,
  );
});

test('a spell sheet is made again only when MPMB says it left it out, and only for a spellcaster', () => {
  const engine = openSheet();
  let made = 0;
  const generate = (): void => {
    made += 1;
  };
  expect(remakeSkippedSpellSheets(engine, null, generate)).toBe(false);
  expect(remakeSkippedSpellSheets(engine, 'Only spells recognized by the automation have been set.', generate)).toBe(
    false,
  );
  // A blank sheet has no spellcasting, so nothing is made even after MPMB's line.
  expect(remakeSkippedSpellSheets(engine, 'No spell sheets have been generated.', generate)).toBe(false);
  expect(made).toBe(0);
});
