/* eslint-disable ts-patterns/no-magic-numbers -- dates and counts are the test data */
// The character store on a stand-in IndexedDB (fake-indexeddb), and backup files.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { CHARACTER_FORMAT, FORMAT_VERSION } from '../engine/sheet-data.ts';
import type { CharacterData } from '../engine/sheet-data.ts';
import { SHEET_ID } from '../engine/sheet-id.ts';
import { BackupError, backupFileName, filledPdfName, makeBackup, planRestore, readBackup } from './backup.ts';
import { CharacterStore, describeCharacter } from './characters.ts';
import type { PreviousVersion, StoredCharacter } from './characters.ts';
import { newEffect } from '../play/effects.ts';

const sheetOf = (fields: Record<string, string>): CharacterData => ({
  format: CHARACTER_FORMAT,
  version: FORMAT_VERSION,
  info: { SheetType: SHEET_ID.type, SheetVersion: SHEET_ID.version },
  numPages: 6,
  fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, { value }])),
});

const NO_ADD_ONS = { files: [], manual: false };

const character = (name: string, day: string, id = name.toLowerCase()): StoredCharacter => {
  const data = sheetOf({ 'PC Name': name, 'Class and Levels': 'Wizard 3', Race: 'Elf' });
  return { meta: describeCharacter(data, NO_ADD_ONS, { id, created: day }, new Date(day)), data };
};

describe('describeCharacter', () => {
  test('takes name, class and species from the sheet and keeps id and creation date', () => {
    const data = sheetOf({ 'PC Name': ' Anna ', 'Class and Levels': 'Paladin 8, Warlock 2', Race: 'Human' });
    const now = new Date('2026-10-29T12:00:00Z');
    expect(describeCharacter(data, NO_ADD_ONS, { id: 'a', created: '2026-01-01T00:00:00.000Z' }, now)).toEqual({
      id: 'a',
      name: 'Anna',
      classes: 'Paladin 8, Warlock 2',
      species: 'Human',
      addOns: NO_ADD_ONS,
      created: '2026-01-01T00:00:00.000Z',
      updated: '2026-10-29T12:00:00.000Z',
    });
  });

  test('adds the level to a class text without one, as MPMB writes classes', () => {
    const only = describeCharacter(
      sheetOf({ 'Class and Levels': 'Evoker', 'Character Level': '10' }),
      NO_ADD_ONS,
      null,
    );
    expect(only.classes).toBe('Evoker 10');
    const both = sheetOf({ 'Class and Levels': 'Paladin 8, Warlock 2', 'Character Level': '10' });
    expect(describeCharacter(both, NO_ADD_ONS, null).classes).toBe('Paladin 8, Warlock 2');
  });

  test('copies the add-ons, so a reactive proxy from the page never reaches IndexedDB', () => {
    const addOns = { files: ['2026/10/29 - x.js'], manual: true };
    const meta = describeCharacter(sheetOf({}), addOns, null);
    expect(meta.addOns).toEqual(addOns);
    expect(meta.addOns).not.toBe(addOns);
    expect(meta.addOns.files).not.toBe(addOns.files);
  });

  test('keeps the homebrew values (ult charges) across saves, as a copy', () => {
    const homebrew = {
      ult: { name: 'Oathbound Judgement', max: 30, charges: 18, kind: 'bonus' as const, text: 'Rule.' },
    };
    const meta = describeCharacter(sheetOf({}), NO_ADD_ONS, { id: 'a', created: '2026-01-01T00:00:00.000Z', homebrew });
    expect(meta.homebrew).toEqual(homebrew);
    expect(meta.homebrew?.ult).not.toBe(homebrew.ult);
    expect(describeCharacter(sheetOf({}), NO_ADD_ONS, null)).not.toHaveProperty('homebrew');
  });

  test('keeps the campaign across saves, also None', () => {
    const before = { id: 'a', created: '2026-01-01T00:00:00.000Z' };
    expect(describeCharacter(sheetOf({}), NO_ADD_ONS, { ...before, campaign: 3 }).campaign).toBe(3);
    expect(describeCharacter(sheetOf({}), NO_ADD_ONS, { ...before, campaign: 'none' }).campaign).toBe('none');
    expect(describeCharacter(sheetOf({}), NO_ADD_ONS, before)).not.toHaveProperty('campaign');
  });

  test('keeps the effects and the mark on attacks against the character, as copies', () => {
    const applied = {
      ac: { field: 1 as const, before: '', beforeNote: '', value: '2', note: 'Shield Stance' },
      attacks: [],
      bonuses: [{ row: 1, weapon: 'Mace', kind: 'hit' as const, before: '0', value: '1' }],
      speed: { before: '30 ft', value: '40 ft' },
      encumbered: { before: '20 ft', value: '30 ft' },
      skill: { key: 'Ste' as const, before: '' as const },
      against: { before: '' as const, value: 'dis' as const },
    };
    const effect = {
      ...newEffect('e', 'Shield Stance'),
      acNumber: 2,
      hit: 1,
      speed: 2,
      skill: 'Ste' as const,
      applied,
    };
    const choice = { row: 2, weapon: 'Dagger', proficient: true, ability: 'Int' as const };
    const homebrew = { effects: [effect], acEdge: 'dis' as const, attackChoices: [choice] };
    const meta = describeCharacter(sheetOf({}), NO_ADD_ONS, { id: 'a', created: '2026-01-01T00:00:00.000Z', homebrew });
    expect(meta.homebrew).toEqual(homebrew);
    expect(meta.homebrew?.attackChoices?.[0]).not.toBe(choice);
    expect(meta.homebrew?.effects?.[0]).not.toBe(effect);
    expect(meta.homebrew?.effects?.[0]?.applied?.ac).not.toBe(applied.ac);
    expect(meta.homebrew?.effects?.[0]?.applied?.bonuses?.[0]).not.toBe(applied.bonuses[0]);
    expect(meta.homebrew?.effects?.[0]?.applied?.speed).not.toBe(applied.speed);
  });

  test('a new character gets a new id; empty fields give empty texts', () => {
    const one = describeCharacter(sheetOf({}), NO_ADD_ONS, null);
    const two = describeCharacter(sheetOf({}), NO_ADD_ONS, null);
    expect(one.id).not.toBe(two.id);
    expect(one).toMatchObject({ name: '', classes: '', species: '' });
    expect(one.created).toBe(one.updated);
  });
});

describe('CharacterStore', () => {
  const fresh = (): Promise<CharacterStore> => CharacterStore.open(new IDBFactory());

  test('keeps characters, lists the last changed first, and deletes them', async () => {
    const store = await fresh();
    const anna = character('Anna', '2026-10-01T00:00:00Z');
    const bo = character('Bo', '2026-10-20T00:00:00Z');
    await store.put(anna, bo);
    expect((await store.list()).map((m) => m.name)).toEqual(['Bo', 'Anna']);
    expect(await store.get('anna')).toEqual(anna);
    await store.delete('bo');
    expect((await store.list()).map((m) => m.name)).toEqual(['Anna']);
    expect(await store.get('bo')).toBeUndefined();
  });

  test('what is stored is still there when the page opens the database again (a reload)', async () => {
    const browser = new IDBFactory();
    const before = await CharacterStore.open(browser);
    await before.put(character('Anna', '2026-10-01T00:00:00Z'));
    before.close();
    const after = await CharacterStore.open(browser);
    expect((await after.get('anna'))?.data.fields['PC Name']).toEqual({ value: 'Anna' });
  });

  test('an update to a new sheet is saved with the copy from before; deleting takes both', async () => {
    const store = await fresh();
    const before = character('Anna', '2026-10-01T00:00:00Z');
    await store.put(before);
    const sheetUpdate = { from: '24.2.0', to: '24.3.0', date: '2026-11-04T00:00:00Z', seen: false, changes: 1 };
    const data = { ...before.data, info: { ...before.data.info, SheetVersion: '24.3.0' } };
    const after = { meta: describeCharacter(data, NO_ADD_ONS, { ...before.meta, sheetUpdate }), data };
    const previous: PreviousVersion = {
      ...before,
      summary: 'Some things that you adjusted manually …',
      changes: [{ field: 'Extra.Notes', before: 'Test Notes', now: '' }],
    };
    await store.putUpdated(after, previous);
    expect(await store.get('anna')).toEqual(after);
    expect((await store.list())[0]?.sheetUpdate).toEqual(sheetUpdate);
    expect(await store.previous('anna')).toEqual(previous);
    await store.delete('anna');
    expect(await store.previous('anna')).toBeUndefined();
  });

  test('undo puts the copy from before back and drops it; keeping changes only the list entry', async () => {
    const store = await fresh();
    const before = character('Anna', '2026-10-01T00:00:00Z');
    const sheetUpdate = { from: '24.2.0', to: '24.3.0', date: '2026-11-04T00:00:00Z', seen: false, changes: 0 };
    const after = { meta: { ...before.meta, sheetUpdate }, data: before.data };
    await store.putUpdated(after, { ...before, summary: '', changes: [] });
    await store.putMeta({ ...after.meta, sheetUpdate: { ...sheetUpdate, seen: true } });
    expect((await store.get('anna'))?.meta.sheetUpdate?.seen).toBe(true);
    expect(await store.previous('anna')).toBeDefined();
    const undone = { ...before.meta, sheetUpdate: { ...sheetUpdate, seen: true, undone: true } };
    await store.put({ meta: undone, data: before.data });
    expect(await store.previous('anna')).toBeDefined();
    await store.dropPrevious('anna');
    expect(await store.get('anna')).toEqual({ meta: undone, data: before.data });
    expect(await store.previous('anna')).toBeUndefined();
  });

  test('a database of the first version opens with its characters and gets the new store', async () => {
    const browser = new IDBFactory();
    const request = browser.open('mpmb-web', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('meta', { keyPath: 'id' });
      request.result.createObjectStore('data');
    };
    const old = await new Promise<IDBDatabase>((resolve) => (request.onsuccess = () => resolve(request.result)));
    const anna = character('Anna', '2026-10-01T00:00:00Z');
    const tx = old.transaction(['meta', 'data'], 'readwrite');
    tx.objectStore('meta').put(anna.meta);
    tx.objectStore('data').put(anna.data, 'anna');
    await new Promise((resolve) => (tx.oncomplete = resolve));
    old.close();
    const store = await CharacterStore.open(browser);
    expect(await store.get('anna')).toEqual(anna);
    expect(await store.previous('anna')).toBeUndefined();
  });

  test('putting a character with a known id replaces it', async () => {
    const store = await fresh();
    await store.put(character('Anna', '2026-10-01T00:00:00Z'));
    await store.put(character('Anna the Bold', '2026-10-02T00:00:00Z', 'anna'));
    expect((await store.list()).map((m) => m.name)).toEqual(['Anna the Bold']);
  });

  test('a newer version in another tab: the old tab lets go and is told, the new one opens', async () => {
    const browser = new IDBFactory();
    let replaced = 0;
    const old = await CharacterStore.open(browser, 'mpmb-web', { replaced: () => replaced++ });
    await old.put(character('Anna', '2026-10-01T00:00:00Z'));
    // The next release's tab, one database version up: before the fix its opening never finished.
    const newer = await CharacterStore.open(browser, 'mpmb-web', {}, 5);
    expect(replaced).toBe(1);
    expect((await newer.list()).map((m) => m.name)).toEqual(['Anna']);
  });

  test('an older tab that does not let go: the new tab is told it waits', async () => {
    const browser = new IDBFactory();
    // A raw connection without the store's handler stands in for a tab of an older release.
    const raw = await new Promise<IDBDatabase>((resolve) => {
      const request = browser.open('mpmb-web', 2);
      request.onsuccess = () => resolve(request.result);
    });
    let blocked = 0;
    const opening = CharacterStore.open(browser, 'mpmb-web', { blocked: () => blocked++ }, 3);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(blocked).toBe(1);
    // Closing the other tab lets the opening go on.
    raw.close();
    expect(await (await opening).list()).toEqual([]);
  });
});

describe('restore points', () => {
  const fresh = (): Promise<CharacterStore> => CharacterStore.open(new IDBFactory());
  /** Anna as she was saved at `day`, with `hp` current hit points of 20. */
  const anna = (day: string, hp = '20'): StoredCharacter => {
    const data = sheetOf({ 'PC Name': 'Anna', 'HP Max': '20', 'HP Current': hp });
    return {
      meta: describeCharacter(data, NO_ADD_ONS, { id: 'anna', created: '2026-10-01T00:00:00Z' }, new Date(day)),
      data,
    };
  };
  const at = (day: string): Date => new Date(day);

  test('keeps the newest three, newest first, and takes none when nothing changed since the last', async () => {
    const store = await fresh();
    expect(await store.addPoint(anna('2026-11-01T00:00:00Z'), 'opened', at('2026-11-01T10:00:00Z'))).toBe(true);
    // Opened again without a change in between: the same sheet, no new point.
    expect(await store.addPoint(anna('2026-11-01T00:00:00Z'), 'opened', at('2026-11-01T11:00:00Z'))).toBe(false);
    await store.addPoint(anna('2026-11-02T00:00:00Z', '15'), 'build', at('2026-11-02T10:00:00Z'));
    await store.addPoint(anna('2026-11-03T00:00:00Z', '10'), 'opened', at('2026-11-03T10:00:00Z'));
    await store.addPoint(anna('2026-11-04T00:00:00Z', '5'), 'reset', at('2026-11-04T10:00:00Z'));
    const points = await store.points('anna');
    expect(points.map((p) => [p.at, p.reason])).toEqual([
      ['2026-11-04T10:00:00.000Z', 'reset'],
      ['2026-11-03T10:00:00.000Z', 'opened'],
      ['2026-11-02T10:00:00.000Z', 'build'],
    ]);
    expect(points[0]?.data.fields['HP Current']).toEqual({ value: '5' });
  });

  test('points taken in the same millisecond are all kept, in the order they were taken', async () => {
    const store = await fresh();
    const moment = at('2026-11-05T10:00:00Z');
    await store.addPoint(anna('2026-11-01T00:00:00Z', '20'), 'import', moment);
    await store.addPoint(anna('2026-11-02T00:00:00Z', '15'), 'opened', moment);
    const [opened] = await store.points('anna');
    if (!opened) throw new Error('no point');
    const now = anna('2026-11-03T00:00:00Z', '3');
    await store.put(now);
    await store.rollBack(now, opened, moment);
    await store.putSynced(anna('2026-11-04T00:00:00Z', '9'), { version: 2, pushed: '' }, 'sync', moment);
    expect((await store.points('anna')).map((p) => [p.reason, p.data.fields['HP Current']])).toEqual([
      ['sync', { value: '15' }],
      ['rollback', { value: '3' }],
      ['import', { value: '20' }],
    ]);
  });

  test('rolling back to the first of two points of the same millisecond puts the new point last', async () => {
    const store = await fresh();
    const moment = at('2026-11-05T10:00:00Z');
    await store.addPoint(anna('2026-11-01T00:00:00Z', '20'), 'import', moment);
    await store.addPoint(anna('2026-11-02T00:00:00Z', '15'), 'opened', moment);
    const [, imported] = await store.points('anna');
    if (!imported) throw new Error('no point');
    await store.rollBack(anna('2026-11-03T00:00:00Z', '3'), imported, moment);
    expect((await store.points('anna')).map((p) => p.reason)).toEqual(['rollback', 'opened']);
  });

  test('after the clock was set back, a new point still counts as the newest', async () => {
    const store = await fresh();
    for (const day of ['12', '13', '14'])
      await store.addPoint(anna(`2026-11-${day}T00:00:00Z`), 'opened', at(`2026-11-${day}T10:00:00Z`));
    await store.addPoint(anna('2026-11-05T00:00:00Z'), 'reset', at('2026-11-05T10:00:00Z'));
    expect((await store.points('anna')).map((p) => p.reason)).toEqual(['reset', 'opened', 'opened']);
  });

  test('each character has its own points, and deleting a character takes its points', async () => {
    const store = await fresh();
    const bo = character('Bo', '2026-11-01T00:00:00Z');
    await store.put(anna('2026-11-01T00:00:00Z'), bo);
    await store.addPoint(anna('2026-11-01T00:00:00Z'), 'opened', at('2026-11-01T10:00:00Z'));
    await store.addPoint(bo, 'opened', at('2026-11-01T10:00:00Z'));
    await store.delete('anna');
    expect(await store.points('anna')).toEqual([]);
    expect((await store.points('bo')).map((p) => p.meta.name)).toEqual(['Bo']);
  });

  test('rolling back swaps: the sheet becomes the point, and the sheet as it was becomes a point', async () => {
    const store = await fresh();
    await store.addPoint(anna('2026-11-01T00:00:00Z', '20'), 'opened', at('2026-11-01T10:00:00Z'));
    await store.addPoint(anna('2026-11-02T00:00:00Z', '15'), 'build', at('2026-11-02T10:00:00Z'));
    const now = {
      ...anna('2026-11-03T00:00:00Z', '3'),
      meta: { ...anna('2026-11-03T00:00:00Z', '3').meta, lastBackup: '2026-11-02T12:00:00.000Z' },
    };
    await store.put(now);
    const [newest] = await store.points('anna');
    if (!newest) throw new Error('no point');
    const meta = await store.rollBack(now, newest, at('2026-11-03T20:00:00Z'));
    // The sheet of the point, as a change of today; the backup date stays the character's own.
    expect(await store.get('anna')).toEqual({ meta, data: newest.data });
    expect(meta).toMatchObject({
      id: 'anna',
      updated: '2026-11-03T20:00:00.000Z',
      lastBackup: '2026-11-02T12:00:00.000Z',
    });
    expect((await store.points('anna')).map((p) => [p.reason, p.data.fields['HP Current']])).toEqual([
      ['rollback', { value: '3' }],
      ['opened', { value: '20' }],
    ]);
  });

  test('a database of version 2 (before restore points) opens with its characters and gets the new store', async () => {
    const browser = new IDBFactory();
    const request = browser.open('mpmb-web', 2);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('meta', { keyPath: 'id' });
      request.result.createObjectStore('data');
      request.result.createObjectStore('previous');
    };
    const old = await new Promise<IDBDatabase>((resolve) => (request.onsuccess = () => resolve(request.result)));
    // What version 2 already holds, written the way it wrote it: the upgrade must leave all of it as it was.
    const saved = anna('2026-11-01T00:00:00Z');
    const before: PreviousVersion = { ...anna('2026-10-20T00:00:00Z', '7'), summary: '', changes: [] };
    const tx = old.transaction(['meta', 'data', 'previous'], 'readwrite');
    tx.objectStore('meta').put(saved.meta);
    tx.objectStore('data').put(saved.data, 'anna');
    tx.objectStore('previous').put(before, 'anna');
    await new Promise((resolve) => (tx.oncomplete = resolve));
    old.close();

    const store = await CharacterStore.open(browser);
    expect(await store.get('anna')).toEqual(saved);
    expect(await store.previous('anna')).toEqual(before);
    expect(await store.points('anna')).toEqual([]);
    expect(await store.addPoint(saved, 'opened')).toBe(true);
    expect(await store.points('anna')).toHaveLength(1);
  });
});

describe('sync records', () => {
  const anna = (day: string, hp = '20'): StoredCharacter => {
    const data = sheetOf({ 'PC Name': 'Anna', 'HP Current': hp });
    return { meta: describeCharacter(data, NO_ADD_ONS, { id: 'anna', created: day }, new Date(day)), data };
  };

  test('a character from the service comes in with its record; a clash keeps the copy here as a point', async () => {
    const store = await CharacterStore.open(new IDBFactory());
    const here = anna('2026-11-15T18:00:00Z', '5');
    await store.put(here);
    // The newest point already has this `updated`: a clash keeps the copy anyway.
    await store.addPoint(here, 'opened', new Date('2026-11-15T18:01:00Z'));
    const there = anna('2026-11-15T18:05:00Z', '15');
    await store.putSynced(there, { version: 4, pushed: there.meta.updated }, 'sync', new Date('2026-11-15T18:06:00Z'));
    expect(await store.get('anna')).toEqual(there);
    expect((await store.syncRecords()).get('anna')).toEqual({ version: 4, pushed: there.meta.updated });
    expect((await store.points('anna')).map((p) => [p.reason, p.data.fields['HP Current']])).toEqual([
      ['sync', { value: '5' }],
      ['opened', { value: '5' }],
    ]);
  });

  test('a delete keeps the record as a mark until the service has heard of it', async () => {
    const store = await CharacterStore.open(new IDBFactory());
    const here = anna('2026-11-15T18:00:00Z');
    await store.put(here);
    await store.setSync('anna', { version: 2, pushed: here.meta.updated });
    await store.delete('anna', { version: 2, pushed: here.meta.updated });
    expect(await store.get('anna')).toBeUndefined();
    expect((await store.syncRecords()).get('anna')).toEqual({ version: 2, pushed: here.meta.updated, deleted: true });
    await store.delete('anna');
    expect((await store.syncRecords()).size).toBe(0);
  });

  test('a database of version 3 (before sync) opens with its characters and points and gets the new store', async () => {
    const browser = new IDBFactory();
    const request = browser.open('mpmb-web', 3);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('meta', { keyPath: 'id' });
      request.result.createObjectStore('data');
      request.result.createObjectStore('previous');
      request.result.createObjectStore('points').createIndex('character', 'meta.id');
    };
    const old = await new Promise<IDBDatabase>((resolve) => (request.onsuccess = () => resolve(request.result)));
    // What version 3 already holds, written the way it wrote it: the upgrade must leave all of it as it was.
    const saved = anna('2026-11-01T00:00:00Z');
    const point = { ...anna('2026-10-20T00:00:00Z', '7'), at: '2026-10-20T00:00:00.000Z', reason: 'opened' };
    const tx = old.transaction(['meta', 'data', 'points'], 'readwrite');
    tx.objectStore('meta').put(saved.meta);
    tx.objectStore('data').put(saved.data, 'anna');
    tx.objectStore('points').put(point, ['anna', point.at]);
    await new Promise((resolve) => (tx.oncomplete = resolve));
    old.close();

    const store = await CharacterStore.open(browser);
    expect(await store.get('anna')).toEqual(saved);
    expect(await store.points('anna')).toEqual([point]);
    expect((await store.syncRecords()).size).toBe(0);
    await store.setSync('anna', { version: 1, pushed: saved.meta.updated });
    expect((await store.syncRecords()).get('anna')?.version).toBe(1);
  });
});

describe('backups', () => {
  const now = new Date('2026-10-29T12:00:00Z');

  test('a backup reads back as it was written, and names the sheet', () => {
    const backup = makeBackup([character('Anna', '2026-10-01T00:00:00Z')], SHEET_ID, now);
    const read = readBackup(JSON.stringify(backup), SHEET_ID);
    expect(read).toEqual(backup);
    expect(read.sheet).toEqual({ type: 'Colorful - A4', version: SHEET_ID.version });
  });

  test('characters of an older sheet the app keeps can be restored; those of an unknown version not', () => {
    const anna = character('Anna', '2026-10-01T00:00:00Z');
    const onOlder = (version: string): StoredCharacter => ({
      ...anna,
      data: { ...anna.data, info: { ...anna.data.info, SheetVersion: version } },
    });
    const made = (sheetVersion: string, ...characters: StoredCharacter[]): string =>
      JSON.stringify(makeBackup(characters, { type: SHEET_ID.type, version: sheetVersion }, now));
    const KEPT = ['24.1.0'];
    // Made by the app before its update to the current version.
    expect(readBackup(made('24.1.0', onOlder('24.1.0')), SHEET_ID, KEPT).characters).toHaveLength(1);
    // Made after the update, with a character not opened since.
    expect(readBackup(made(SHEET_ID.version, anna, onOlder('24.1.0')), SHEET_ID, KEPT).characters).toHaveLength(2);
    expect(() => readBackup(made('24.1.0', onOlder('24.1.0')), SHEET_ID)).toThrow('wrong-sheet');
    expect(() => readBackup(made(SHEET_ID.version, onOlder('23.9.0')), SHEET_ID, KEPT)).toThrow(
      'wrong-sheet: Colorful - A4 v23.9.0',
    );
  });

  test('refuses what it cannot restore, saying why', () => {
    const problem = (text: string): string => {
      try {
        readBackup(text, SHEET_ID);
        return 'restored';
      } catch (err) {
        return err instanceof BackupError ? `${err.problem} ${err.detail}`.trim() : String(err);
      }
    };
    const good = makeBackup([character('Anna', '2026-10-01T00:00:00Z')], SHEET_ID, now);
    expect(problem('%PDF-1.7')).toBe('not-a-backup');
    expect(problem('{"some":"json"}')).toBe('not-a-backup');
    expect(problem(JSON.stringify({ ...good, version: 2 }))).toBe('newer-backup');
    expect(problem(JSON.stringify({ ...good, sheet: { type: 'Printer Friendly', version: '24.2.0' } }))).toBe(
      'wrong-sheet Printer Friendly v24.2.0',
    );
    expect(problem(JSON.stringify({ ...good, characters: [] }))).toBe('not-a-backup');
    expect(problem(JSON.stringify({ ...good, characters: [{ meta: { id: 'x' }, data: {} }] }))).toBe('not-a-backup');
    // A list entry the start page can't draw (here without its add-ons) is refused, not stored.
    const anna = character('Anna', '2026-10-01T00:00:00Z');
    const { addOns: _dropped, ...withoutAddOns } = anna.meta;
    expect(problem(JSON.stringify({ ...good, characters: [{ ...anna, meta: withoutAddOns }] }))).toBe('not-a-backup');
    expect(problem(JSON.stringify({ ...good, characters: [{ ...anna, meta: { ...anna.meta, name: null } }] }))).toBe(
      'not-a-backup',
    );
  });

  test('file names: the character for one, "backup" for more, and the day', () => {
    const anna = character('Zoë Ånneliese & Co.', '2026-10-01T00:00:00Z');
    expect(backupFileName([anna], now)).toBe('mpmb-web-zoe-anneliese-co-2026-10-29.json');
    expect(backupFileName([anna, anna], now)).toBe('mpmb-web-backup-2026-10-29.json');
    expect(backupFileName([character('', '2026-10-01T00:00:00Z', 'x')], now)).toBe('mpmb-web-backup-2026-10-29.json');
  });

  test('a filled MPMB PDF is named after the character and the day', () => {
    expect(filledPdfName('Zoë Ånneliese & Co.', now)).toBe('zoe-anneliese-co-mpmb-2026-10-29.pdf');
    expect(filledPdfName('', now)).toBe('character-mpmb-2026-10-29.pdf');
    // Just after midnight in Germany, it is still the day before in UTC.
    const zone = process.env.TZ;
    process.env.TZ = 'Europe/Berlin';
    try {
      const late = new Date(2026, 11, 22, 0, 20);
      expect(filledPdfName('', late)).toBe('character-mpmb-2026-12-22.pdf');
      expect(backupFileName([], late)).toBe('mpmb-web-backup-2026-12-22.json');
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  test('restoring adds new characters and replaces those with the same id, warning when older', () => {
    const backup = makeBackup(
      [character('Anna', '2026-10-01T00:00:00Z'), character('Bo', '2026-10-20T00:00:00Z')],
      SHEET_ID,
      now,
    );
    const plan = planRestore(backup, [{ id: 'anna', updated: '2026-10-05T00:00:00.000Z' }]);
    expect(plan.map((p) => [p.character.meta.name, p.replaces, p.older])).toEqual([
      ['Anna', true, true],
      ['Bo', false, false],
    ]);
  });
});
