// Every magic item and spell that MPMB and add-on scripts know, for the game master (src/engine/script-items.ts). The
// add-ons are made up for the tests.
import { describe, expect, test } from 'vitest';
import srd from '../src/dm/data/srd-creatures.json' with { type: 'json' };
import { findItem, handOutText } from '../src/dm/items.ts';
import type { Monster } from '../src/dm/monster.ts';
import { castsSpells, readSpells, spellFinder } from '../src/dm/spells.ts';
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

const SONG = `var iFileName = "Mill Song.js";
RequiredSheetVersion("24.0.0");
SpellsList["mill song"] = {
  name : "Mill Song",
  source : ["SRD24", 0],
  classes : ["bard"],
  level : 2,
  school : "Ench",
  time : "Act",
  range : "60 ft",
  components : "V",
  duration : "Conc, 1 min",
  save : "Wis",
  description : "It hums.",
  descriptionFull : ["The mill *hums* along.", "Whoever hears it dances."]
};
SpellsList["nameless song"] = { level : 1 };`;

/** Read once for all tests: a blank sheet takes a moment. */
const answer = read([
  { key: 'lantern', text: LANTERN },
  { key: 'song', text: SONG },
  { key: 'broken', text: 'MagicItemsList[ = 1;' },
]);

describe('the items of add-on scripts', () => {
  const { items, broken } = answer;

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

describe('the spells', () => {
  const spells = readSpells(answer.spells);
  const spellsIn = spellFinder(spells);
  const named = (text: string) => spellsIn(text).flatMap(({ spell }) => (spell ? [spell.name] : []));

  test("a script's spell comes along with its whole text, marked", () => {
    expect(spells.filter((spell) => spell.added)).toEqual([
      {
        name: 'Mill Song',
        alt: '',
        level: 2,
        school: 'Enchantment',
        time: 'Act',
        range: '60 ft',
        components: 'V',
        duration: '1 min',
        concentration: true,
        save: 'Wis',
        text: expect.stringMatching(/hums[^]*\n[^]*dances/) as string,
        added: true,
      },
    ]);
    expect(named('At Will: mill song, Light')).toEqual(['Mill Song', 'Light']);
  });

  test("every spell of MPMB's has its text", () => {
    expect(spells.length).toBeGreaterThan(300);
    expect(spells.filter((spell) => !spell.text.trim())).toEqual([]);
    // All of them, and none of it cut: the limits for odd scripts are far away.
    expect(spells).toEqual(answer.spells);
  });

  test("every spell in the lists of the SRD's monsters is found, and none left over", () => {
    /**
     * A line of a Spellcasting list; its group is the spells.
     * Matches "- **At Will:** Light, Fly"; doesn't match "The mage casts one of the following spells".
     * Try it: https://regex101.com/?regex=%5E-%20%5C*%5C*%5B%5E*%5D%2B%5C*%5C*%20(.%2B)%24&testString=-%20**At%20Will%3A**%20Light%2C%20Fly
     */
    const LIST = /^- \*\*[^*]+\*\* (.+)$/;
    /** A bracket after a spell: " (level 5 version)". Try it: https://regex101.com/?regex=%5C(%5B%5E)%5D*%5C)&flags=g&testString=Fireball%20(level%205%20version) */
    const BRACKETS = /\([^)]*\)/g;
    const lines = (srd as Monster[])
      .flatMap((monster) => monster.groups.flatMap((group) => group.entries.filter(castsSpells)))
      .flatMap(({ text }) => text.split('\n'))
      .flatMap((line) => LIST.exec(line)?.[1] ?? []);
    expect(lines.length).toBeGreaterThan(100);
    const leftOver = lines.flatMap((line) =>
      spellsIn(line)
        .filter((piece) => !piece.spell)
        .flatMap(({ text }) => text.replace(BRACKETS, '').match(/\p{L}+/gu) ?? []),
    );
    expect(leftOver).toEqual([]);
  });
});
