// The two SRD reference characters (made and saved in Acrobat, see test/characters/README.md) and
// helpers to run the engine on them.
import fs from 'node:fs';
import { Engine } from '../src/engine/engine.ts';
import type { Host } from '../src/engine/host.ts';
import { ImportHost, importSheet } from '../src/engine/import-sheet.ts';
import { withAppLists } from '../src/engine/app-lists.ts';
import { mpmbScripts } from '../src/engine/scripts.ts';
import type { CharacterData } from '../src/engine/sheet-data.ts';
import { blankSheet, characterSheet } from '../src/engine/sheet.ts';
import { allowTimer } from '../src/engine/startup.ts';
import { serveDocument, sourceDocument } from '../src/engine/source-doc.ts';
import type { SourceReply, SourceRequest } from '../src/engine/source-doc.ts';
import type { SheetSnapshot } from '../src/engine/types.ts';
import { ScriptedHost } from './hosts.ts';
import { vmRealm } from './vm-realm.ts';

export const REFERENCE_CHARACTERS = ['paladin8-warlock2', 'wizard10-evoker'] as const;
export type ReferenceCharacter = (typeof REFERENCE_CHARACTERS)[number];

/** The sheet as Acrobat saved it. */
export function referenceSheet(name: ReferenceCharacter): SheetSnapshot {
  const data = JSON.parse(
    fs.readFileSync(new URL(`characters/${name}.json`, import.meta.url), 'utf8'),
  ) as CharacterData;
  return characterSheet(data);
}

/**
 * Opens a sheet the way the worker does: load the scripts, let the opening timers the app allows run,
 * then run every Format script for the text each field shows.
 */
export function openSheet(sheet: SheetSnapshot = blankSheet(), host: Host = new ScriptedHost()): Engine {
  const engine = Engine.load({ sheet, scripts: withAppLists(mpmbScripts), host, realm: vmRealm(), allowTimer });
  engine.runTimers();
  engine.doc.calculateNow();
  engine.doc.formatAll();
  return engine;
}

/**
 * A reference character moved onto the current blank sheet with MPMB's "Import from another sheet", as
 * the app updates a character saved on an older version; through JSON both ways, as between two workers.
 */
export function updatedSheet(name: ReferenceCharacter): { old: Engine; fresh: Engine } {
  const old = openSheet(referenceSheet(name));
  return { old, fresh: movedToBlank(old) };
}

/** The character of an open sheet, moved onto the current blank sheet the same way. */
export function movedToBlank(old: Engine): Engine {
  const host = new ImportHost(new ScriptedHost());
  const fresh = openSheet(blankSheet(), host);
  const serve = serveDocument(old.tools.realm.global, old.tools.copy);
  const link = (request: SourceRequest): SourceReply =>
    JSON.parse(JSON.stringify(serve(JSON.parse(JSON.stringify(request)) as SourceRequest))) as SourceReply;
  importSheet(fresh, sourceDocument(fresh.tools, link), host);
  return fresh;
}
