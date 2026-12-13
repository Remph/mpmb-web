// The older sheet the app keeps (vendor/versions/<version>/): a character saved on it opens with that
// version's own scripts and sheet data and moves to the current sheet with MPMB's import, as the worker does
// with a SheetPack. The other update tests open the old side with the current scripts, so only this one runs
// the kept scripts. The reference characters were saved in Acrobat on v24.2.0.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { withAppLists } from '../src/engine/app-lists.ts';
import { Engine } from '../src/engine/engine.ts';
import type { SheetScript } from '../src/engine/engine.ts';
import { ImportHost, importSheet } from '../src/engine/import-sheet.ts';
import { fieldValues, sheetChanges } from '../src/engine/sheet-changes.ts';
import { applyCharacter, unpackSheet } from '../src/engine/sheet-data.ts';
import type { CharacterData, PackedSheet } from '../src/engine/sheet-data.ts';
import { SHEET_ID } from '../src/engine/sheet-id.ts';
import { blankSheet } from '../src/engine/sheet.ts';
import { serveDocument, sourceDocument } from '../src/engine/source-doc.ts';
import type { SourceReply, SourceRequest } from '../src/engine/source-doc.ts';
import { allowTimer } from '../src/engine/startup.ts';
import { openSheet } from './characters.ts';
import type { ReferenceCharacter } from './characters.ts';
import { ScriptedHost } from './hosts.ts';
import { asCurrentScripts } from './upstream-changes.ts';
import { vmRealm } from './vm-realm.ts';

const KEPT = '24.2.0';
/** MPMB's document scripts, as in vendor/mpmb/ (src/engine/scripts.ts). */
const SCRIPT_COUNT = 27;
/** Two engines on MPMB's scripts and an import take a while. */
const SLOW = 120_000;
/** Spell texts the v24.2.1 "dmg," fix changes when the import makes the spell sheet again. */
const DMG_TEXTS: Record<ReferenceCharacter, number> = { 'paladin8-warlock2': 0, 'wizard10-evoker': 7 };
const folder = new URL(`../vendor/versions/${KEPT}/`, import.meta.url);

/** The kept version's scripts, as sheet-versions.ts hands them to the worker. */
function keptScripts(): SheetScript[] {
  return ['_functions', '_variables'].flatMap((part) =>
    fs
      .readdirSync(new URL(`${part}/`, folder))
      .filter((file) => file.endsWith('.js'))
      .map((file) => ({
        name: path.basename(file, '.js'),
        code: fs.readFileSync(new URL(`${part}/${file}`, folder), 'utf8'),
      })),
  );
}

/** The reference character on the kept sheet, moved onto the current one through JSON, as between two workers. */
function update(name: ReferenceCharacter): { old: Engine; fresh: Engine; host: ImportHost } {
  const packed = JSON.parse(fs.readFileSync(new URL('colorful-a4.json', folder), 'utf8')) as PackedSheet;
  const data = JSON.parse(
    fs.readFileSync(new URL(`characters/${name}.json`, import.meta.url), 'utf8'),
  ) as CharacterData;
  const sheet = applyCharacter(unpackSheet(packed), data);
  const old = Engine.load({
    sheet,
    scripts: withAppLists(keptScripts()),
    host: new ScriptedHost(),
    realm: vmRealm(),
    allowTimer,
  });
  old.runTimers();
  old.doc.formatAll();
  const host = new ImportHost(new ScriptedHost());
  const fresh = openSheet(blankSheet(), host);
  const serve = serveDocument(old.tools.realm.global, old.tools.copy);
  const link = (request: SourceRequest): SourceReply =>
    JSON.parse(JSON.stringify(serve(JSON.parse(JSON.stringify(request)) as SourceRequest))) as SourceReply;
  importSheet(fresh, sourceDocument(fresh.tools, link), host);
  return { old, fresh, host };
}

describe(`the kept sheet v${KEPT}`, () => {
  test("holds MPMB's scripts and the blank sheet of that version", () => {
    const packed = JSON.parse(fs.readFileSync(new URL('colorful-a4.json', folder), 'utf8')) as PackedSheet;
    expect(packed.info.SheetVersion).toBe(KEPT);
    expect(keptScripts().map((s) => s.name)).toContain('Startup');
    expect(keptScripts()).toHaveLength(SCRIPT_COUNT);
  });

  test('is kept byte for byte as written, not reformatted', () => {
    // Prettier once reformatted the kept copy (#135 review): .prettierignore must cover vendor/versions/*/.
    // tools/extract-sheet.ts writes the sheet data on one line, and MPMB indents its scripts with tabs.
    const text = fs.readFileSync(new URL('colorful-a4.json', folder), 'utf8');
    expect(text).toBe(`${JSON.stringify(JSON.parse(text))}\n`);
    expect(keptScripts().find((s) => s.name === 'Startup')?.code).toContain('\tcalcStop();');
  });

  test.each(['paladin8-warlock2', 'wizard10-evoker'] as const)(
    '%s opens on its own scripts and moves to the current sheet without errors',
    (name) => {
      const { old, fresh, host } = update(name);
      expect(old.stats.errors).toEqual([]);
      expect(fresh.stats.errors).toEqual([]);
      expect(host.summary).not.toBeNull();
      expect(fresh.snapshot().info.SheetVersion).toBe(SHEET_ID.version);
      const changes = sheetChanges(fieldValues(old.snapshot()), fieldValues(fresh.snapshot()), {
        from: KEPT,
        to: SHEET_ID.version,
      });
      // The same entries as the update window lists for the reference opened on the current scripts
      // (test/sheet-changes.test.ts): only the v24.2.1 spell text fix and the wizard's staff page.
      const spells = changes.filter((c) => c.field.startsWith('SSfront#0.'));
      expect(spells).toHaveLength(DMG_TEXTS[name]);
      spells.forEach((c) => expect(c.now).toBe(asCurrentScripts(c.before)));
      expect(changes.filter((c) => !c.field.startsWith('SSfront#0.') && !c.field.startsWith('SSmore#0.'))).toEqual([]);
    },
    SLOW,
  );
});
