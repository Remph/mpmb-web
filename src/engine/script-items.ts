// Every magic item and spell that MPMB and a set of add-on scripts know, for the game master's hand-outs and stat
// blocks: a blank sheet that carries the scripts opens, its lists are read, and the sheet is thrown away. Nobody is
// asked anything on the way.
import type { ScriptFile } from './add-ons.ts';
import { addOnsOf } from './add-ons.ts';
import { Engine } from './engine.ts';
import type { EngineOptions } from './engine.ts';
import type { Host } from './host.ts';
import { ALL_MAGIC_ITEMS_SCRIPT, readMagicItems } from './magic-item-text.ts';
import type { ListedMagicItem } from './magic-item-text.ts';
import { applyCharacter, CHARACTER_FORMAT, FORMAT_VERSION } from './sheet-data.ts';
import { blankSheet } from './sheet.ts';
import { ALL_SPELLS_SCRIPT, readAllSpells, type ListedSpell } from './spell-text.ts';

export interface ScriptItems {
  items: ListedMagicItem[];
  spells: ListedSpell[];
  /** The scripts (by their keys) that MPMB dropped because they don't run. */
  broken: string[];
}

/** Closes whatever the scripts put up: MPMB takes that as "cancel". */
const SILENT: Host = { alert: () => null, dialog: () => null, popUpMenu: () => null };

export function readScriptItems(
  files: readonly ScriptFile[],
  options: Pick<EngineOptions, 'scripts' | 'realm' | 'allowTimer'>,
): ScriptItems {
  const blank = blankSheet();
  const engine = Engine.load({
    ...options,
    host: SILENT,
    sheet: applyCharacter(blank, {
      format: CHARACTER_FORMAT,
      version: FORMAT_VERSION,
      info: blank.info,
      numPages: blank.numPages,
      fields: {
        // A sheet that was used before: MPMB's welcome text and source selection stay away.
        'Opening Remember': { value: 'Yes' },
        'User_Imported_Files.Stringified': {
          value: `(${JSON.stringify(Object.fromEntries(files.map(({ key, text }) => [key, text])))})`,
        },
      },
    }),
  });
  engine.runTimers();
  const kept = new Set(addOnsOf(engine).files);
  return {
    items: readMagicItems(engine.evaluate(ALL_MAGIC_ITEMS_SCRIPT)),
    spells: readAllSpells(engine.evaluate(ALL_SPELLS_SCRIPT)),
    broken: files.map(({ key }) => key).filter((key) => !kept.has(key)),
  };
}
