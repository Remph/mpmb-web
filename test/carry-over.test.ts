// A saved character moves to a newer sheet of the same form as it is (src/engine/carry-over.ts), not through
// MPMB's import, which builds it again and loses what the player changed by hand (a background's feat came
// back and moved every feat down a row).
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { carryOver, sameForm } from '../src/engine/carry-over.ts';
import { ImportHost, importSheet } from '../src/engine/import-sheet.ts';
import { fieldValues, sheetChanges } from '../src/engine/sheet-changes.ts';
import { applyCharacter, diffCharacter } from '../src/engine/sheet-data.ts';
import type { CharacterData } from '../src/engine/sheet-data.ts';
import { SHEET_ID } from '../src/engine/sheet-id.ts';
import { blankSheet } from '../src/engine/sheet.ts';
import { serveDocument, sourceDocument } from '../src/engine/source-doc.ts';
import type { SourceReply, SourceRequest } from '../src/engine/source-doc.ts';
import type { Bookmark, SheetSnapshot } from '../src/engine/types.ts';
import { openSheet } from './characters.ts';
import { ScriptedHost } from './hosts.ts';
import { KEPT_VERSIONS, keptBlank, openKept } from './kept-sheet.ts';

/** Engines on MPMB's scripts take a while. */
const SLOW = 120_000;

/** The SRD paladin marked as saved on this version (Acrobat saved it on v24.2.0): a spell sheet's line names it. */
function paladin(kept: string): CharacterData {
  const file = new URL('characters/paladin8-warlock2.json', import.meta.url);
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as CharacterData;
  data.info.SheetVersion = kept;
  return data;
}

/**
 * The SRD paladin on a kept sheet, changed by hand after MPMB's automation, as the group's players do: the
 * Acolyte background's Magic Initiate swapped for Alert, the background's lifestyle emptied.
 */
function handChanged(kept: string): { data: CharacterData; values: Record<string, string> } {
  const old = openKept(kept, paladin(kept));
  old.edit('Feat Name 1', 'Alert');
  old.edit('Lifestyle', '');
  expect(old.stats.errors).toEqual([]);
  return { data: diffCharacter(keptBlank(kept), old.snapshot()), values: fieldValues(old.snapshot()) };
}

/** Every bookmark, depth first. */
const allBookmarks = (outline: Bookmark[]): Bookmark[] => outline.flatMap((b) => [b, ...allBookmarks(b.children)]);
const findBookmark = (outline: Bookmark[], start: string): Bookmark | undefined =>
  allBookmarks(outline).find((b) => b.name.startsWith(start));

describe('carrying a character over to a sheet of the same form', () => {
  test.each(KEPT_VERSIONS)('v%s has the same form as the current sheet', (kept) => {
    expect(sameForm(keptBlank(kept), blankSheet())).toBe(true);
  });

  test('a changed field, a missing field or another calculation order is another form; texts are not', () => {
    const now = blankSheet();
    const changed = (change: (sheet: SheetSnapshot) => void): SheetSnapshot => {
      const sheet = structuredClone(now);
      change(sheet);
      return sheet;
    };
    expect(
      sameForm(
        changed((s) => (s.fields['PC Name']!.value = 'Someone')),
        now,
      ),
    ).toBe(true);
    expect(
      sameForm(
        changed((s) => (s.fields['PC Name']!.richValue = '<body/>')),
        now,
      ),
    ).toBe(true);
    expect(
      sameForm(
        changed((s) => (s.fields['PC Name']!.userName = 'Name')),
        now,
      ),
    ).toBe(false);
    expect(
      sameForm(
        changed((s) => (s.fields['PC Name']!.flags += 1)),
        now,
      ),
    ).toBe(false);
    expect(
      sameForm(
        changed((s) => delete s.fields['PC Name']),
        now,
      ),
    ).toBe(false);
    expect(
      sameForm(
        changed((s) => s.calcOrder.reverse()),
        now,
      ),
    ).toBe(false);
    expect(
      sameForm(
        changed((s) => (s.outline[0]!.name = 'Menu')),
        now,
      ),
    ).toBe(true);
    expect(
      sameForm(
        changed((s) => (s.outline[0]!.action = 'app.alert("x")')),
        now,
      ),
    ).toBe(false);
  });

  test.each(KEPT_VERSIONS)(
    "takes the newer sheet's document info and bookmark names, and keeps the fields (v%s)",
    (kept) => {
      const older = keptBlank(kept);
      const newer = blankSheet();
      const data: CharacterData = { ...paladin(kept), outline: structuredClone(older.outline) };
      const carried = carryOver(data, older, newer);
      expect(carried.info.SheetVersion).toBe(SHEET_ID.version);
      expect(carried.info.Title).toBe(newer.info.Title);
      expect(carried.fields).toBe(data.fields);
      expect(findBookmark(carried.outline ?? [], 'Get Latest Version')?.name).toBe(
        `Get Latest Version (current: v${SHEET_ID.version})`,
      );
      // Without a saved outline the newer sheet's own applies.
      expect(carryOver(paladin(kept), older, newer).outline).toBeUndefined();
    },
  );

  test.each(KEPT_VERSIONS)(
    "keeps everything the player changed by hand, where MPMB's import brings the automation back (v%s)",
    (kept) => {
      const { data, values } = handChanged(kept);
      expect(values['Feat Name 1']).toBe('Alert');
      expect(values['Lifestyle']).toBe('');

      const carried = openSheet(applyCharacter(blankSheet(), carryOver(data, keptBlank(kept), blankSheet())));
      expect(carried.stats.errors).toEqual([]);
      expect(carried.snapshot().info.SheetVersion).toBe(SHEET_ID.version);
      const now = fieldValues(carried.snapshot());
      expect(sheetChanges(values, now, { from: kept, to: SHEET_ID.version })).toEqual([]);
      // The version texts the player never changed come from the new sheet.
      expect(String(carried.snapshot().fields['SheetInformation']?.value)).toContain(`v${SHEET_ID.version}`);

      // Why not the import: it applies the background again, whose feat comes back first, and its lifestyle.
      const old = openKept(kept, data);
      const host = new ImportHost(new ScriptedHost());
      const imported = openSheet(blankSheet(), host);
      const serve = serveDocument(old.tools.realm.global, old.tools.copy);
      const link = (request: SourceRequest): SourceReply =>
        JSON.parse(JSON.stringify(serve(JSON.parse(JSON.stringify(request)) as SourceRequest))) as SourceReply;
      importSheet(imported, sourceDocument(imported.tools, link), host);
      const after = fieldValues(imported.snapshot());
      expect([after['Feat Name 1'], after['Feat Name 2'], after['Lifestyle']]).toEqual([
        'Magic Initiate [Cleric]',
        'Alert',
        'modest',
      ]);
    },
    SLOW,
  );
});
