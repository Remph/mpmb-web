// The encounters' state against a stand-in IndexedDB: the first read when the area opens must not undo a change made
// while it runs (the deploy of #133 failed on it: "+ New" tapped while the database was still opening, the read then
// put back the empty list, and the new encounter's page showed "not found").
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEncounter, startFight } from './encounter.ts';

/** A fresh module each time: the state is a single instance that keeps its database open. */
const fresh = async () => (await import('./encounters.svelte.ts')).encounters;

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => vi.unstubAllGlobals());

describe('the encounters state', () => {
  it('keeps an encounter saved while the first read runs', async () => {
    const encounters = await fresh();
    const loading = encounters.load();
    const saving = encounters.save(newEncounter('enc:new', 'Untitled', new Date()));
    await Promise.all([loading, saving]);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:new']);
  });

  it('keeps an encounter saved while the first read runs, next to the ones already kept', async () => {
    const before = await fresh();
    await before.load();
    await before.save(newEncounter('enc:old', 'The mill', new Date('2026-12-01')));

    vi.resetModules();
    const encounters = await fresh();
    const loading = encounters.load();
    const saving = encounters.save(newEncounter('enc:new', 'Untitled', new Date()));
    await Promise.all([loading, saving]);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:new', 'enc:old']);
  });

  it('keeps a fight ended while the first read runs ended', async () => {
    const before = await fresh();
    await before.load();
    // A fight with no one in it is enough: the read must not bring back the one that was ended.
    await before.setFight(startFight('fight:old', newEncounter('enc:old', 'The mill', new Date()), []));
    expect(before.fight).not.toBeNull();

    vi.resetModules();
    const encounters = await fresh();
    const loading = encounters.load();
    const ending = encounters.endFight();
    await Promise.all([loading, ending]);
    expect(encounters.fight).toBeNull();
  });
});
