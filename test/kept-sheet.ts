// The older sheets the app keeps (vendor/versions/<version>/) as the worker gets them in a SheetPack: their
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

const VERSIONS = new URL('../vendor/versions/', import.meta.url);

/** Every version the app keeps, oldest first ("24.2.0"). */
export const KEPT_VERSIONS: readonly string[] = fs
  .readdirSync(VERSIONS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

export const keptFolder = (version: string): URL => new URL(`${version}/`, VERSIONS);

/** A kept version's scripts, as sheet-versions.ts hands them to the worker. */
export function keptScripts(version: string): SheetScript[] {
  const folder = keptFolder(version);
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

const keptPacked = (version: string): PackedSheet =>
  JSON.parse(fs.readFileSync(new URL('colorful-a4.json', keptFolder(version)), 'utf8')) as PackedSheet;

/** A kept version's blank sheet. */
export const keptBlank = (version: string): SheetSnapshot => unpackSheet(keptPacked(version));

/** A character opened on a kept version, as the worker opens it with a pack. */
export function openKept(version: string, data: CharacterData, host = new ScriptedHost()): Engine {
  const old = Engine.load({
    sheet: applyCharacter(keptBlank(version), data),
    scripts: withAppLists(keptScripts(version)),
    host,
    realm: vmRealm(),
    allowTimer,
  });
  old.runTimers();
  old.doc.formatAll();
  return old;
}
