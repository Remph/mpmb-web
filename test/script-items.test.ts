// Every magic item that MPMB and add-on scripts know, for the game master's hand-outs (src/engine/script-items.ts). The
// add-ons are made up for the tests.
import { describe, expect, test } from 'vitest';
import { findItem, handOutText } from '../src/dm/items.ts';
import { withAppLists } from '../src/engine/app-lists.ts';
import { readScriptItems } from '../src/engine/script-items.ts';
import { mpmbScripts } from '../src/engine/scripts.ts';
import { allowTimer } from '../src/engine/startup.ts';
import { LAGER_LIMITS } from '../src/lager/protocol.ts';
import { vmRealm } from './vm-realm.ts';

const LANTERN = `var iFileName = "Lantern of Testing.js";
RequiredSheetVersion("24.0.0");
SourceList["HB"] = { name : "Homebrew", abbreviation : "HB", group : "Testing" };
MagicItemsList["lantern of testing"] = {
  name : "Lantern of Testing",
  source : ["HB", 0],
  type : "wondrous item",
  rarity : "rare",
  attunement : true,
  prerequisite : "Requires attunement by a tester",
  description : "This lantern glows whenever a test passes.",
  descriptionFull : ["This lantern *glows* whenever a test passes.", "It goes out when one fails."],
  allowDuplicates : true
};
MagicItemsList["tester's rod"] = {
  name : "Tester's Rod",
  source : ["HB", 0],
  type : "rod",
  rarity : "uncommon",
  description : "Two of them.",
  choices : ["Short", "Long"],
  "short" : { rarity : "common" },
  "long" : { name : "Long Rod of Testing", rarity : "rare", descriptionFull : "Longer than the short one." }
};`;

const read = (files: { key: string; text: string }[]) =>
  readScriptItems(files, { scripts: withAppLists(mpmbScripts), realm: vmRealm(), allowTimer });

describe('the items of add-on scripts', () => {
  const { items, broken } = read([
    { key: 'lantern', text: LANTERN },
    { key: 'broken', text: 'MagicItemsList[ = 1;' },
  ]);

  test("lists the scripts' items, marked, beside MPMB's own; a broken script is named and stops nothing", () => {
    expect(items.filter((item) => item.added).map((item) => item.name)).toEqual(['Lantern of Testing', "Tester's Rod"]);
    expect(findItem(items, 'Cloak of Protection')).toMatchObject({ rarity: 'Uncommon', attunement: true });
    expect(broken).toEqual(['broken']);
  });

  test('an item handed out brings its rarity, who can use it and its whole text', () => {
    expect(handOutText(findItem(items, 'lantern of testing')!, null)).toEqual({
      name: 'Lantern of Testing',
      rarity: 'rare',
      note:
        'wondrous item, rare (requires attunement by a tester)\n\n' +
        'This lantern glows whenever a test passes.\n\nIt goes out when one fails.',
    });
  });

  test("a version is found by its own name, or by the item's with the version in brackets", () => {
    const long = findItem(items, 'long rod of testing');
    expect(long).toMatchObject({ name: "Tester's Rod", version: 'Long' });
    expect(handOutText(long!, long!.version)).toMatchObject({ name: 'Long Rod of Testing', rarity: 'rare' });
    expect(findItem(items, 'Tester’s Rod (Short)')).toMatchObject({ version: 'Short' });
  });

  test("every item of MPMB's list fits a hand-out, in each of its versions", () => {
    const texts = items.flatMap((item) => [null, ...item.choices].map((choice) => handOutText(item, choice)));
    expect(texts.length).toBeGreaterThan(items.length);
    texts.forEach(({ name, note }) => {
      expect(name).not.toBe('');
      expect(name.length).toBeLessThanOrEqual(LAGER_LIMITS.itemName);
      expect(note.length).toBeLessThanOrEqual(LAGER_LIMITS.note);
    });
  });
});
