// The own monsters' warning that this browser keeps nothing: it goes again with the first save that works. And whether
// the monsters and their pictures were read at all, which a campaign file must not leave out without a word.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import type { Monster } from './monster.ts';
import { ownMonsters } from './own.svelte.ts';

afterEach(() => vi.unstubAllGlobals());

const shade: Monster = {
  id: 'own:shade',
  source: 'own',
  name: 'Shade',
  kind: '',
  cr: '',
  ac: null,
  hp: null,
  hpDice: '',
  speed: '',
  initiative: null,
  scores: [null, null, null, null, null, null],
  saves: [null, null, null, null, null, null],
  defences: {},
  notes: [],
  groups: [],
};

it('takes the warning back once a save or a delete works again', async () => {
  const broken = {
    open: () => {
      throw new Error('storage is off');
    },
  };
  vi.stubGlobal('indexedDB', broken);
  expect(await ownMonsters.save(shade)).toBe(false);
  expect(ownMonsters.failed).toBe(true);
  vi.stubGlobal('indexedDB', new IDBFactory());
  expect(await ownMonsters.save(shade)).toBe(true);
  expect(ownMonsters.failed).toBe(false);

  ownMonsters.failed = true;
  expect(await ownMonsters.remove(shade.id)).toBe(true);
  expect(ownMonsters.failed).toBe(false);
});

it('says whether they were read', async () => {
  vi.resetModules();
  const { ownMonsters: own } = await import('./own.svelte.ts');
  const { monsterPictures } = await import('./monster-pictures.svelte.ts');
  vi.stubGlobal('indexedDB', {
    open: () => {
      throw new Error('storage is off');
    },
  });
  await Promise.all([own.load(), monsterPictures.load()]);
  expect([own.read, monsterPictures.read]).toEqual([false, false]);
  vi.stubGlobal('indexedDB', new IDBFactory());
  await Promise.all([own.load(), monsterPictures.load()]);
  expect([own.read, monsterPictures.read]).toEqual([true, true]);
});
