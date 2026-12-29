// A class changed or lowered after an add-on script brought a new book. MPMB writes the book into each feature's first
// line and looked for the features by that line, so the old class's stayed on the sheet (src/engine/upstream-fixes.ts).
// Characters saved before the fix are put right when they open (src/engine/class-leftovers.ts).
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { FILES_DIALOG_SCRIPT, answerFilesDialog } from '../src/engine/add-ons.ts';
import type { ScriptChanges } from '../src/engine/add-ons.ts';
import { tidyClassFeatures } from '../src/engine/class-leftovers.ts';
import type { Engine } from '../src/engine/engine.ts';
import type { DialogView } from '../src/engine/host.ts';
import { applyCharacter, diffCharacter } from '../src/engine/sheet-data.ts';
import { blankSheet } from '../src/engine/sheet.ts';
import { UPSTREAM_FIXES } from '../src/engine/upstream-fixes.ts';
import { REFERENCE_CHARACTERS, openSheet, referenceSheet } from './characters.ts';
import { ScriptedHost } from './hosts.ts';
import { KEPT_VERSIONS, keptBlank, keptFolder, openKept } from './kept-sheet.ts';

/** MPMB's lists name the pages of this book already; a script only has to bring the book itself. */
const BOOK = `var iFileName = "Book.js";
RequiredSheetVersion("24.0.0");
SourceList.PHB24 = { name : "A Second Book", abbreviation : "BOOK", group : "Primary Sources", date : "2024/09/17" };`;

/** Two subclasses that write the same texts, as when two scripts bring the same one. */
const TWINS = `var iFileName = "Twins.js";
RequiredSheetVersion("24.0.0");
["first", "second"].forEach(function (key) {
	AddSubClass("rogue", key, {
		regExpSearch : RegExp("^(?=.*rogue)(?=.*" + key + ").*$", "i"),
		subname : "Twin",
		fullname : "The " + key + " twin",
		source : ["HB", 0],
		features : {
			"subclassfeature3.1" : { name : "Twin Trick", source : ["HB", 0], minlevel : 3, description : "\\n   My twin helps." },
			"cunning strike" : { name : "Cunning Strike", source : ["HB", 0], minlevel : 5, description : "\\n   We strike." }
		}
	});
});`;

/** A class of the same name with other features; MPMB takes the newer one for "Barbarian". */
const OWN_BARBARIAN = `var iFileName = "Own.js";
RequiredSheetVersion("24.0.0");
SourceList.OWN = { name : "My Own Book", abbreviation : "OWN", group : "Homebrew", date : "2026/01/01" };
ClassList["own barbarian"] = eval(ClassList.barbarian.toSource());
ClassList["own barbarian"].source = ["OWN", 1];
ClassList["own barbarian"].features = {
	"temper" : { name : "Temper", source : ["OWN", 1], minlevel : 1, description : "\\n   I lose it." }
};`;

/** Changes the sheet's add-on scripts as the "Add-on scripts" window does. */
function sheetWithScripts() {
  let answer: ReturnType<typeof answerFilesDialog> | null = null;
  const picked: string[] = [];
  class Host extends ScriptedHost {
    override dialog(view: DialogView, first: boolean) {
      return answer?.(view) ?? super.dialog(view, first);
    }
    override openFile() {
      return picked.shift() ?? null;
    }
  }
  const engine = openSheet(undefined, new Host());
  const scripts = (changes: ScriptChanges) => {
    picked.push(...changes.add);
    answer = answerFilesDialog(changes);
    engine.evaluate(FILES_DIALOG_SCRIPT);
    engine.runTimers();
    answer = null;
  };
  const files = () => Object.keys(engine.tools.realm.global.CurrentScriptFiles as object);
  return { engine, scripts, files };
}

/** The character saved and opened again: MPMB reads the class anew. */
const reopened = (engine: Engine): Engine =>
  openSheet(applyCharacter(blankSheet(), diffCharacter(blankSheet(), engine.snapshot())));

const FEATURES = 'Class Features';
const textOf = (engine: Engine, field = FEATURES): string => String(engine.values()[field] ?? '').replace(/\r/g, '\n');
/** Without the books: "(Barbarian 1, BOOK 51)" as "(Barbarian 1)". */
const withoutBooks = (text: string): string => text.replace(/, (?:SRD'24|BOOK) \d+\)/g, ')');
const setClass = (engine: Engine, text: string): boolean => engine.edit('Class and Levels', text);
/** The features of a new character of this class. */
const freshFeatures = (text: string): string => {
  const engine = openSheet();
  setClass(engine, text);
  return textOf(engine);
};
const allNotes = (engine: Engine): string =>
  Object.keys(engine.values())
    .filter((name) => name === 'Extra.Notes' || name.includes('Notes.Left') || name.includes('Notes.Right'))
    .map((name) => textOf(engine, name))
    .join('\n');

describe('after a script brought another book', () => {
  test.each([
    ['another class', 'Barbarian (Path of the Berserker) 3', 'Bard (College of Lore) 3'],
    ['a lower level', 'Barbarian (Path of the Berserker) 5', 'Barbarian 2'],
    ['a higher level', 'Fighter (Champion) 3', 'Fighter (Champion) 11'],
    ['another class beside one that stays', 'Rogue 2, Barbarian 2', 'Rogue 2, Bard 2'],
  ])('%s leaves the features a new character has', (_, from, to) => {
    const { engine, scripts } = sheetWithScripts();
    setClass(engine, from);
    scripts({ remove: [], add: [BOOK] });
    setClass(engine, to);
    expect(withoutBooks(textOf(engine))).toBe(withoutBooks(freshFeatures(to)));
    expect(engine.stats.errors).toEqual([]);
  });

  test('the same when the book goes again', () => {
    const { engine, scripts, files } = sheetWithScripts();
    scripts({ remove: [], add: [BOOK] });
    setClass(engine, 'Barbarian 3');
    expect(textOf(engine)).toContain('(Barbarian 1, BOOK 51)');
    scripts({ remove: files(), add: [] });
    setClass(engine, 'Bard 3');
    expect(textOf(engine)).toBe(freshFeatures('Bard 3'));
  });

  test('a chosen option leaves the notes with its class', () => {
    const { engine, scripts } = sheetWithScripts();
    setClass(engine, 'Sorcerer 3');
    engine.evaluate('ClassFeatureOptions(["sorcerer", "metamagic", "careful spell", "extra"])');
    engine.runTimers();
    expect(allNotes(engine)).toContain('Careful Spell');
    scripts({ remove: [], add: [BOOK] });
    setClass(engine, 'Bard 3');
    expect(allNotes(engine)).not.toContain('Careful Spell');
  });

  test.each([
    ['Wizard 3', 'Expanding and Replacing a Spellbook'],
    // Its first line names only the book: "(SRD'24 56)".
    ['Paladin (Oath of Devotion) 3', 'Tenets of the Oath of Devotion'],
  ])('the notes page of a %s goes with the class', (from, note) => {
    const { engine, scripts } = sheetWithScripts();
    setClass(engine, from);
    expect(allNotes(engine)).toContain(note);
    scripts({ remove: [], add: [BOOK] });
    setClass(engine, 'Bard 3');
    expect(allNotes(engine)).not.toContain(note);
  });
});

// A companion's traits go through the same function, and there one name can stand for two traits.
test('a companion’s trait that goes leaves another of the same name', () => {
  const engine = openSheet();
  engine.edit(FEATURES, '##◆ Multiattack##. One.\n##◆ Multiattack##. Two.');
  engine.evaluate(`applyClassFeatureText("remove", ["${FEATURES}"], ["##\\u25C6 Multiattack##", ""], "", "")`);
  expect(textOf(engine)).toBe('##◆ Multiattack##. Two.');
});

describe('armour that came with a class feature', () => {
  test.each([
    ['Barbarian 1', 'Unarmored Defense (Con)'],
    ['Monk 1', 'Unarmored Defense (Wis)'],
    ['Sorcerer (Draconic Sorcery) 3', 'Draconic Resilience'],
  ])('goes with the %s', (from, armour) => {
    const engine = openSheet();
    setClass(engine, from);
    expect(textOf(engine, 'AC Armor Description')).toBe(armour);
    setClass(engine, 'Bard 1');
    expect(textOf(engine, 'AC Armor Description')).toBe('');
    expect(textOf(engine, 'AC Armor Bonus')).toBe('');
  });

  test('armour the player put on stays', () => {
    const engine = openSheet();
    setClass(engine, 'Barbarian 1');
    engine.edit('AC Armor Description', 'Chain Mail');
    setClass(engine, 'Bard 1');
    expect(textOf(engine, 'AC Armor Description')).toBe('Chain Mail');
    expect(textOf(engine, 'AC Armor Bonus')).toBe('16');
  });
});

describe('opening a character that still has the old text', () => {
  /** A Bard as saved before the fix: the Barbarian's features above the Bard's. */
  const mixed = (change: (old: string) => string = (old) => old) => {
    // MPMB took the old class's heading off; only the features stayed.
    const old = change(freshFeatures('Barbarian 3').replace(/^\*\*.*\n/, ''));
    const engine = openSheet();
    setClass(engine, 'Bard (College of Lore) 3');
    const own = textOf(engine);
    engine.edit(FEATURES, `${old}\n\n${own}`);
    return { engine, own };
  };

  test('takes out the features of the class it no longer has', () => {
    const { engine, own } = mixed();
    expect(textOf(engine)).toContain('Rage');
    expect(tidyClassFeatures(engine)).toBeGreaterThan(0);
    expect(textOf(engine)).toBe(own);
    expect(tidyClassFeatures(engine)).toBe(0);
  });

  test('keeps a feature the player wrote in', () => {
    const { engine, own } = mixed((old) => old.replace('I have Advantage on', 'At night I have Advantage on'));
    tidyClassFeatures(engine);
    const text = textOf(engine);
    expect(text).toContain('At night I have Advantage on Dexterity saving throws');
    expect(text).not.toContain('Rage#');
    expect(text.endsWith(own)).toBe(true);
  });

  test('keeps the player’s own lines and features', () => {
    const { engine, own } = mixed(
      () => '#◆ Lucky Coin# (Barbarian 1)\nMy coin always lands on its edge.\n\n\nMy own line',
    );
    const before = textOf(engine);
    expect(tidyClassFeatures(engine)).toBe(0);
    expect(textOf(engine)).toBe(before);
    expect(before).toContain(own);
  });

  test('takes out a feature above the level, a second copy, and an earlier level’s numbers', () => {
    const low = freshFeatures('Barbarian 2');
    const high = freshFeatures('Barbarian 9');
    const primal = /#◆ Primal Knowledge#[^#]*#\[[^\n]*\n[^\n]*/.exec(high)?.[0] ?? '';
    const danger = /#◆ Danger Sense#[^\n]*\n[^\n]*/.exec(low)?.[0] ?? '';
    const rageOf = (text: string) => /#◆ Rage#[^\n]*(?:\n(?!\s*\n|#)[^\n]*)*/.exec(text)?.[0] ?? '';
    expect(rageOf(high)).not.toBe(rageOf(low));
    const engine = openSheet();
    setClass(engine, 'Barbarian 2');
    engine.edit(FEATURES, `${low.replace(rageOf(low), rageOf(high))}\n${primal}\n${danger}`);
    expect(tidyClassFeatures(engine)).toBe(3);
    expect(textOf(engine)).toBe(low);
  });

  test('a feature that another subclass writes the same way is not a leftover', () => {
    const { engine, scripts } = sheetWithScripts();
    scripts({ remove: [], add: [TWINS] });
    setClass(engine, 'Rogue (second) 5');
    expect(textOf(engine)).toContain('Twin Trick');
    expect(textOf(engine)).toContain('We strike.');
    expect(tidyClassFeatures(engine)).toBe(0);
  });

  test.each([
    ['class', 'classExcl', 'barbarian'],
    ['subclass', 'classExcl', 'barbarian-berserker'],
    ['book', 'globalExcl', 'SRD24'],
  ])('keeps the features of a %s switched off in the Sources', (_, list, key) => {
    const engine = openSheet();
    setClass(engine, 'Barbarian (Path of the Berserker) 5');
    const before = textOf(engine);
    expect(engine.evaluate('classes.known.barbarian.subclass')).toBe('barbarian-berserker');
    engine.evaluate(`CurrentSources.${list} = ["${key}"]; SetStringifieds("sources")`);
    const again = reopened(engine);
    // MPMB doesn't find it any more, yet the character still is one.
    expect(again.evaluate('classes.known.barbarian && classes.known.barbarian.subclass')).toBeFalsy();
    expect(tidyClassFeatures(again)).toBe(0);
    expect(textOf(again)).toBe(before);
  });

  test('keeps the features of a class that a later script brings its own version of', () => {
    const { engine, scripts } = sheetWithScripts();
    setClass(engine, 'Barbarian 5');
    const before = textOf(engine);
    scripts({ remove: [], add: [OWN_BARBARIAN] });
    const again = reopened(engine);
    expect(again.evaluate('Object.keys(classes.known).join()')).toBe('own barbarian');
    expect(tidyClassFeatures(again)).toBe(0);
    expect(textOf(again)).toBe(before);
  });

  test('an odd class from a script doesn’t keep the character from opening', () => {
    const { engine } = mixed();
    const before = textOf(engine);
    engine.evaluate('ClassList.barbarian.subclasses = null');
    expect(tidyClassFeatures(engine)).toBe(0);
    expect(textOf(engine)).toBe(before);
    expect(engine.stats.errors).toHaveLength(1);
    expect(engine.evaluate('Object.keys(classes.known).join()')).toBe('bard');
  });

  test.each(REFERENCE_CHARACTERS)('changes nothing on %s', (name) => {
    expect(tidyClassFeatures(openSheet(referenceSheet(name)))).toBe(0);
  });

  test('leaves a class set to manual alone', () => {
    const { engine } = mixed();
    engine.evaluate('CurrentVars.manual.classes = "Bard 3 "');
    expect(tidyClassFeatures(engine)).toBe(0);
  });
});

// A character saved on an older sheet opens on that sheet's scripts, which part lines with carriage returns.
test.each(KEPT_VERSIONS)('the kept sheet v%s drops the old features too, and keeps its line breaks', (kept) => {
  const engine = openKept(kept, diffCharacter(keptBlank(kept), keptBlank(kept)));
  setClass(engine, 'Barbarian 3');
  const old = String(engine.values()[FEATURES]);
  expect(old).toContain('\r');
  engine.edit(FEATURES, old.replace(/SRD'24 \d+/g, 'BOOK 51'));
  setClass(engine, 'Bard 3');
  const own = String(engine.values()[FEATURES]);
  expect(own).not.toContain('Rage');
  engine.edit(FEATURES, `${old.replace(/^.*\r/, '')}\r\r${own}`);
  expect(tidyClassFeatures(engine)).toBeGreaterThan(0);
  expect(engine.values()[FEATURES]).toBe(own);
});

// Each fix does nothing once its text is gone. v24.2.0 has no getCompareRegex: notes pages are only
// mended on the later sheets.
const FIXED = ['applyClassFeatureText', 'processArmorOptions'];
test.each([
  ['current', new URL('../vendor/mpmb/_functions/', import.meta.url), [...FIXED, 'getCompareRegex']],
  ...KEPT_VERSIONS.map((kept): [string, URL, string[]] => [
    kept,
    new URL('_functions/', keptFolder(kept)),
    kept === '24.2.0' ? FIXED : [...FIXED, 'getCompareRegex'],
  ]),
])('the fixes find their lines in the %s scripts', (_, folder, names) => {
  const source = fs
    .readdirSync(folder)
    .map((file) => fs.readFileSync(new URL(file, folder), 'utf8'))
    .join('\n');
  names.forEach((name) => {
    const start = source.indexOf(`function ${name}(`);
    const body = source.slice(start, source.indexOf('\n}', start));
    const edits = UPSTREAM_FIXES.filter((fix) => fix.name === name).flatMap((fix) => fix.edits);
    expect(edits.length).toBeGreaterThan(0);
    edits.forEach((edit) => expect(body.match(edit.find)).toHaveLength(1));
  });
});
