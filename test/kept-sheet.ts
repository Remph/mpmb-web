// The older sheet the app keeps (vendor/versions/<version>/) as the worker gets it in a SheetPack: its
// scripts and blank sheet, and a character opened on them.
import fs from 'node:fs';
import path from 'node:path';
import { withAppLists } from '../src/engine/app-lists.ts';
import { Engine } from '../src/engine/engine.ts';
import type { SheetScript } from '../src/engine/engine.ts';
import { applyCharacter, unpackSheet } from '../src/engine/sheet-data.ts';
import type { CharacterData, PackedSheet } from '../src/engine/sheet-data.ts';
import { allowTimer } from '../src/engine/startup.ts';
import type { SheetSnapshot } from '../src/engine/types.ts';
import { ScriptedHost } from './hosts.ts';
import { vmRealm } from './vm-realm.ts';

export const KEPT = '24.2.0';
export const keptFolder = new URL(`../vendor/versions/${KEPT}/`, import.meta.url);

/** The kept version's scripts, as sheet-versions.ts hands them to the worker. */
export function keptScripts(): SheetScript[] {
  return ['_functions', '_variables'].flatMap((part) =>
    fs
      .readdirSync(new URL(`${part}/`, keptFolder))
      .filter((file) => file.endsWith('.js'))
      .map((file) => ({
        name: path.basename(file, '.js'),
        code: fs.readFileSync(new URL(`${part}/${file}`, keptFolder), 'utf8'),
      })),
  );
}

export const keptPacked = (): PackedSheet =>
  JSON.parse(fs.readFileSync(new URL('colorful-a4.json', keptFolder), 'utf8')) as PackedSheet;

/** The kept version's blank sheet. */
export const keptBlank = (): SheetSnapshot => unpackSheet(keptPacked());

/** A character opened on the kept version, as the worker opens it with a pack. */
export function openKept(data: CharacterData, host = new ScriptedHost()): Engine {
  const old = Engine.load({
    sheet: applyCharacter(keptBlank(), data),
    scripts: withAppLists(keptScripts()),
    host,
    realm: vmRealm(),
    allowTimer,
  });
  old.runTimers();
  old.doc.formatAll();
  return old;
}
