/* eslint-disable ts-patterns/no-magic-numbers -- sizes and counts are the test data */
// The worker's parts that run without a browser: the answer channel and the field views. The whole
// path through a real worker is test/browser/engine-check.html.
import { describe, expect, test } from 'vitest';
import { openSheet, referenceSheet, REFERENCE_CHARACTERS } from '../../test/characters.ts';
import { vmRealm } from '../../test/vm-realm.ts';
import { addOnsOf, scriptFilesOf } from '../engine/add-ons.ts';
import { withAppLists } from '../engine/app-lists.ts';
import { BUILDER_INFO_SCRIPT, readBuilderInfo } from '../engine/builder.ts';
import { COMPANION_OPTIONS_SCRIPT, readCompanionOptions } from '../engine/companion-options.ts';
import type { Engine } from '../engine/engine.ts';
import { magicItemScript, readMagicItem, similarMagicItem } from '../engine/magic-item-text.ts';
import { readScriptItems } from '../engine/script-items.ts';
import { mpmbScripts } from '../engine/scripts.ts';
import { fieldValues } from '../engine/sheet-changes.ts';
import { diffCharacter } from '../engine/sheet-data.ts';
import { blankSheet } from '../engine/sheet.ts';
import { preparedSpells, SPELLS_READ_SCRIPT } from '../engine/spells.ts';
import { allowTimer } from '../engine/startup.ts';
import { readWildShapeOptions, WILD_SHAPE_OPTIONS_SCRIPT } from '../engine/wild-shape-options.ts';
import { createChannel, fitsChannel, sendAnswer, waitForAnswer } from './channel.ts';
import { ONLY_READ, ShownViews, viewsOf } from './views.ts';

describe('channel', () => {
  test('carries an answer from the page to the worker, and is empty again afterwards', () => {
    const channel = createChannel(1024);
    const answer = { type: 'close', result: 'ok', state: { name: 'Zoë •' } };
    sendAnswer(channel, answer);
    expect(waitForAnswer(channel)).toEqual(answer);
    sendAnswer(channel, null);
    expect(waitForAnswer(channel)).toBeNull();
  });

  test('refuses an answer larger than the buffer', () => {
    expect(() => sendAnswer(createChannel(8), 'more than eight bytes')).toThrow('too large');
  });

  test('tells whether an answer fits, counting what JSON adds', () => {
    expect(fitsChannel('abcdef', 8)).toBe(true);
    // Six characters, but two quotes are escaped: "a\"b\"cd" is ten bytes.
    expect(fitsChannel('a"b"cd', 8)).toBe(false);
  });
});

describe('field views', () => {
  test('after an edit, only the fields that look different are sent', () => {
    const engine = openSheet();
    const shown = new ShownViews();
    const all = Object.keys(shown.update(engine.doc).changed).length;
    expect(all).toBe(engine.doc.states.size);
    engine.edit('PC Name', 'Ada');
    const { changed, removed } = shown.update(engine.doc);
    expect(changed['PC Name']?.value).toBe('Ada');
    expect(shown.views['PC Name']?.value).toBe('Ada');
    expect(Object.keys(changed).length).toBeLessThan(all / 100);
    expect(removed).toEqual([]);
    expect(shown.update(engine.doc)).toEqual({ changed: {}, removed: [] });
  });

  test('a field that goes back to how it looked is sent again', () => {
    const engine = openSheet();
    const shown = new ShownViews();
    shown.update(engine.doc);
    engine.edit('PC Name', 'Ada');
    shown.update(engine.doc);
    engine.edit('PC Name', '');
    expect(shown.update(engine.doc).changed['PC Name']?.value).toBe('');
  });

  test('fields of new pages come, and go again with their pages', () => {
    const engine = openSheet();
    const shown = new ShownViews();
    shown.update(engine.doc);
    const before = new Set(engine.doc.states.keys());
    engine.evaluate('tDoc.getTemplate("SSfront").spawn(0, true, false)');
    const { changed } = shown.update(engine.doc);
    const made = Object.keys(changed).filter((name) => !before.has(name));
    expect(made.length).toBeGreaterThan(100);
    made.forEach((name) => engine.doc.states.delete(name));
    expect(shown.update(engine.doc).removed.sort()).toEqual(made.sort());
    expect(shown.views[made[0]!]).toBeUndefined();
  });

  test('what was sent stays as it was while the engine goes on', () => {
    const engine = openSheet();
    const shown = new ShownViews();
    const first = shown.update(engine.doc).changed;
    const state = engine.doc.states.get('PC Name')!;
    state.style.textColor = ['RGB', 1, 0, 0];
    state.def.widgets[0]!.rect[0] = -1;
    // The page and keepingPrepared read the views of before the command.
    expect(first['PC Name']).toEqual(shown.views['PC Name']);
    expect(first['PC Name']?.style.textColor).not.toEqual(['RGB', 1, 0, 0]);
    expect(first['PC Name']?.widgets[0]?.rect[0]).not.toBe(-1);
    expect(shown.update(engine.doc).changed['PC Name']?.style.textColor).toEqual(['RGB', 1, 0, 0]);
  });

  test('after opening, fields with a Format script carry the text they show', () => {
    const views = viewsOf(openSheet(referenceSheet('paladin8-warlock2')).doc);
    expect(views['Ath']).toMatchObject({ value: '3', text: '+3' });
    expect(views['Weight Carried']?.text).toMatch(/ kg$/);
  });

  test('a new class changes many fields: values, texts and what is shown', () => {
    const engine = openSheet();
    const shown = new ShownViews();
    shown.update(engine.doc);
    engine.edit('Class and Levels', 'Wizard 3');
    const { changed } = shown.update(engine.doc);
    expect(changed['Proficiency Bonus']?.value).toBe('2');
    expect(Object.keys(changed).length).toBeGreaterThan(50);
  });
});

describe('commands that only read', () => {
  // The worker compares no fields after these, so one that wrote a field would leave the page with the old value.
  const jobs: Record<string, (engine: Engine) => unknown> = {
    save: (engine) => diffCharacter(blankSheet(), engine.snapshot()),
    addOns: addOnsOf,
    builder: (engine) => readBuilderInfo(engine.evaluate(BUILDER_INFO_SCRIPT)),
    scriptFiles: scriptFilesOf,
    companionOptions: (engine) => readCompanionOptions(engine.evaluate(COMPANION_OPTIONS_SCRIPT)),
    wildShapeOptions: (engine) => readWildShapeOptions(engine.evaluate(WILD_SHAPE_OPTIONS_SCRIPT)),
    magicItem: (engine) => readMagicItem(engine.evaluate(magicItemScript('Cloak of Protection'))),
    similarMagicItem: (engine) => similarMagicItem((script) => engine.evaluate(script), 'Cloak of Protecion'),
    // Reads a blank sheet of its own.
    scriptItems: () =>
      readScriptItems([], { scripts: withAppLists(mpmbScripts), realm: vmRealm(), allowTimer }).items.length,
    values: (engine) => fieldValues(engine.snapshot()),
    prepared: (engine) => preparedSpells(viewsOf(engine.doc)),
    // Its own work is on the PDF; of the sheet it takes the snapshot.
    exportPdf: (engine) => engine.snapshot(),
  };

  test('each of them is tried here', () => {
    expect(Object.keys(jobs).sort()).toEqual([...ONLY_READ].sort());
  });

  test.each([
    ...REFERENCE_CHARACTERS.map((name) => ({ name, classes: '' })),
    { name: REFERENCE_CHARACTERS[1], classes: 'Fighter 3' },
  ])('they leave every field and menu of $name $classes as it was', ({ name, classes }) => {
    const engine = openSheet(referenceSheet(name));
    if (classes) engine.edit('Class and Levels', classes);
    const shown = new ShownViews();
    shown.update(engine.doc);
    const menu = () => JSON.stringify(engine.doc.bookmarkRoot, (key, value: unknown) => (key === 'parent' ? 0 : value));
    const before = menu();
    Object.entries(jobs).forEach(([command, job]) => {
      job(engine);
      expect({ command, ...shown.update(engine.doc) }).toEqual({ command, changed: {}, removed: [] });
    });
    expect(menu()).toBe(before);
  });

  test("reading the spells isn't one of them: MPMB may work out a spell save DC again on the way", () => {
    const engine = openSheet(referenceSheet('wizard10-evoker'));
    // The wizard's spell sheet stays, its class is gone.
    engine.edit('Class and Levels', 'Fighter 3');
    const shown = new ShownViews();
    shown.update(engine.doc);
    engine.evaluate(SPELLS_READ_SCRIPT);
    expect(Object.keys(shown.update(engine.doc).changed)).toContain('P7.SSmore.spellshead.dc.0');
    expect(ONLY_READ.has('spells')).toBe(false);
  });
});
