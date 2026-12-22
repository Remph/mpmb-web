// The encounters' state against a stand-in IndexedDB: the first read when the area opens must not undo a change made
// while it runs ("+ New" tapped while the database was still opening once failed: the read then
// put back the empty list, and the new encounter's page showed "not found").
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEncounter, startFight } from './encounter.ts';
import type { DmStore } from './store.ts';

/** No campaign with this id is stored: such an encounter goes into the first one. */
const CAMPAIGN = { id: 'camp:none', start: 'all' } as const;

/** A fresh module each time: the state is a single instance that keeps its database open. */
const fresh = async () => (await import('./encounters.svelte.ts')).encounters;

/** Runs `meanwhile` once, at the start of the next read of the encounters (after resetModules: the fresh module's). */
const duringNextRead = async (meanwhile: () => unknown) => {
  const { DmStore: Store } = await import('./store.ts');
  const read = Store.prototype.encounters;
  const spy = vi.spyOn(Store.prototype, 'encounters').mockImplementationOnce(function (this: DmStore) {
    const reading = read.call(this);
    meanwhile();
    return reading;
  });
  return spy;
};

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the encounters state', () => {
  it('keeps an encounter saved while the first read runs', async () => {
    const encounters = await fresh();
    const loading = encounters.load();
    const saving = encounters.save(newEncounter('enc:new', 'Untitled', new Date(), CAMPAIGN));
    await Promise.all([loading, saving]);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:new']);
  });

  it('keeps an encounter saved while the first read runs, next to the ones already kept', async () => {
    const before = await fresh();
    await before.load();
    await before.save(newEncounter('enc:old', 'The mill', new Date('2026-12-01'), CAMPAIGN));

    vi.resetModules();
    const encounters = await fresh();
    const loading = encounters.load();
    const saving = encounters.save(newEncounter('enc:new', 'Untitled', new Date(), CAMPAIGN));
    await Promise.all([loading, saving]);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:new', 'enc:old']);
  });

  it('keeps a fight ended while the first read runs ended', async () => {
    const before = await fresh();
    await before.load();
    // A fight with no one in it is enough: the read must not bring back the one that was ended.
    await before.setFight(startFight('fight:old', newEncounter('enc:old', 'The mill', new Date(), CAMPAIGN), []));
    expect(before.fight).not.toBeNull();

    vi.resetModules();
    const encounters = await fresh();
    const loading = encounters.load();
    const ending = encounters.endFight();
    await Promise.all([loading, ending]);
    expect(encounters.fight).toBeNull();
  });

  it('reads again when an encounter is saved during the first read', async () => {
    const encounters = await fresh();
    let saving: Promise<boolean> | undefined;
    const spy = await duringNextRead(() => {
      saving = encounters.save(newEncounter('enc:new', 'Untitled', new Date(), CAMPAIGN));
    });
    await encounters.load();
    await saving;
    expect(spy).toHaveBeenCalledTimes(2);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:new']);
  });

  it('keeps an encounter saved while another is removed', async () => {
    const encounters = await fresh();
    await encounters.load();
    await encounters.save(newEncounter('enc:old', 'The mill', new Date('2026-12-01'), CAMPAIGN));
    let saving: Promise<boolean> | undefined;
    await duringNextRead(() => {
      saving = encounters.save(newEncounter('enc:new', 'Untitled', new Date(), CAMPAIGN));
    });
    // A remove that reads the list back gets the save during that read; one that doesn't read gets it afterwards.
    await encounters.remove('enc:old');
    saving ??= encounters.save(newEncounter('enc:new', 'Untitled', new Date(), CAMPAIGN));
    await saving;
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:new']);

    vi.resetModules();
    const again = await fresh();
    await again.load();
    expect(again.list.map((e) => e.id)).toEqual(['enc:new']);
  });
});
