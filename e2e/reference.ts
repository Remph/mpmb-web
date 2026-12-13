// The SRD reference characters (test/characters/) for the browser tests that restore them from a backup.
import fs from 'node:fs';
import { SHEET_ID } from '../src/engine/sheet-id.ts';

/** The sheet the app runs, as a backup names it. */
export const CURRENT_SHEET = { type: SHEET_ID.type, version: SHEET_ID.version };

/**
 * A reference character marked as saved on the current sheet. Acrobat saved them on v24.2.0; on a newer
 * sheet the app would first move them over (MPMB's update runs, and its window opens), which only the
 * update's own test (smoke.spec.ts) wants. The fields are the same on both versions.
 */
export function currentCharacter(name: 'paladin8-warlock2' | 'wizard10-evoker'): {
  info: Record<string, string>;
  fields: Record<string, { value?: unknown }>;
} {
  const data = JSON.parse(fs.readFileSync(`test/characters/${name}.json`, 'utf8')) as {
    info: Record<string, string>;
    fields: Record<string, { value?: unknown }>;
  };
  data.info.SheetVersion = SHEET_ID.version;
  return data;
}
