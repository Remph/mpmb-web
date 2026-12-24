// The SRD reference characters (test/characters/) for the browser tests that restore them from a backup (restore.ts).
import fs from 'node:fs';
import { SHEET_ID } from '../src/engine/sheet-id.ts';

/** The sheet the app runs, as a backup names it. */
export const CURRENT_SHEET = { type: SHEET_ID.type, version: SHEET_ID.version };

export interface ReferenceCharacter {
  info: Record<string, string>;
  fields: Record<string, { value?: unknown }>;
}
type ReferenceName = 'paladin8-warlock2' | 'wizard10-evoker';

/** A reference character as Acrobat saved it, on v24.2.0: for the tests of an older sheet's update. */
export function savedCharacter(name: ReferenceName): ReferenceCharacter {
  return JSON.parse(fs.readFileSync(`test/characters/${name}.json`, 'utf8')) as ReferenceCharacter;
}

/**
 * A reference character marked as saved on the current sheet. Acrobat saved them on v24.2.0; on a newer
 * sheet the app would first move them over (MPMB's update runs, and its window opens), which only the
 * update's own test (smoke.spec.ts) wants. The fields are the same on both versions.
 */
export function currentCharacter(name: ReferenceName): ReferenceCharacter {
  const data = savedCharacter(name);
  data.info.SheetVersion = SHEET_ID.version;
  return data;
}
