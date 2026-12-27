// The encounters' state against a stand-in IndexedDB: the first read when the area opens must not undo a change made
// while it runs ("+ New" tapped while the database was still opening once failed: the read then
// put back the empty list, and the new encounter's page showed "not found").
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEncounter, startFight, withSent, type Encounter, type Loot } from './encounter.ts';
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
    const ending = encounters.endFight(() => true);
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

describe('where the running fight’s turns go', () => {
  it('is kept with it, and doesn’t make this the tab that sends them', async () => {
    const encounters = await fresh();
    await encounters.load();
    expect(await encounters.keepTurnsAt(7)).toBe(true);
    expect(encounters.fight).toBeNull();
    await encounters.setFight(startFight('fight:1', newEncounter('enc:1', 'The mill', new Date(), CAMPAIGN), []));
    encounters.fightFromElsewhere = true;
    await encounters.keepTurnsAt(7);
    expect(encounters.fightFromElsewhere).toBe(true);
    vi.resetModules();
    const again = await fresh();
    await again.load();
    expect(again.fight).toMatchObject({ id: 'fight:1', turnsAt: 7 });
  });
});

describe('loot nobody has when the fight ends', () => {
  const row = (id: string): Loot => ({ id, name: id, kind: 'magic', count: 1, source: '', sent: false });
  /** A fight at the mill with two things in its pile, the lantern handed out already. */
  async function fought() {
    const encounters = await fresh();
    await encounters.load();
    const mill = newEncounter('enc:mill', 'The mill', new Date('2026-12-01'), CAMPAIGN);
    await encounters.save(mill);
    // Saved within the same millisecond, the list after a reload could show either first.
    await vi.waitUntil(() => new Date().toISOString() > encounters.list[0]!.changed);
    await encounters.save(newEncounter('enc:next', 'The bridge', new Date('2026-12-02'), CAMPAIGN));
    await encounters.setFight({ ...startFight('fight:1', mill, []), loot: [row('bell'), row('lantern')] });
    return { encounters, mill };
  }
  const open = (one: Loot) => one.id === 'bell';
  const leftAt = (list: readonly Encounter[]) =>
    list.find((e) => e.id === 'enc:mill')!.left.map(({ id, fight }) => `${id} of ${fight}`);

  it('stays with the encounter, also after a reload, and doesn’t move it up the list', async () => {
    const { encounters } = await fought();
    await encounters.endFight(open);
    expect(leftAt(encounters.list)).toEqual(['bell of fight:1']);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:next', 'enc:mill']);
    vi.resetModules();
    const again = await fresh();
    await again.load();
    expect(again.fight).toBeNull();
    expect(leftAt(again.list)).toEqual(['bell of fight:1']);
    expect(again.list.map((e) => e.id)).toEqual(['enc:next', 'enc:mill']);
  });

  it('leaves the encounter in its place when it goes to the Lager or is cleared later', async () => {
    const { encounters } = await fought();
    const before = encounters.list[1]!.changed;
    await encounters.endFight(open);
    await encounters.changeLoot('fight:1', withSent(['bell'], 'Ashfall'));
    expect(encounters.list[1]).toMatchObject({ id: 'enc:mill', changed: before, left: [{ id: 'bell', sent: true }] });
    await encounters.setLeft('enc:mill', []);
    expect(encounters.list[1]).toMatchObject({ id: 'enc:mill', changed: before, left: [] });
    vi.resetModules();
    const again = await fresh();
    await again.load();
    expect(again.list.map((e) => [e.id, e.left.length])).toEqual([
      ['enc:next', 0],
      ['enc:mill', 0],
    ]);
    // Its encounter deleted meanwhile: nothing comes back.
    await encounters.remove('enc:mill');
    await encounters.setLeft('enc:mill', []);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:next']);
  });

  it('stays too when another fight takes the place of its own', async () => {
    const { encounters } = await fought();
    await encounters.startFight(startFight('fight:2', encounters.list[0]!, []), open);
    expect(encounters.fight?.id).toBe('fight:2');
    expect(leftAt(encounters.list)).toEqual(['bell of fight:1']);
  });

  it('is marked where it is by then: in the fight, or at the encounter', async () => {
    const { encounters } = await fought();
    await encounters.changeLoot('fight:1', withSent(['lantern']));
    expect(encounters.fight?.loot.map((one) => one.sent)).toEqual([false, true]);
    await encounters.endFight(open);
    await encounters.changeLoot('fight:1', withSent(['bell'], 'Ashfall'));
    expect(encounters.list.find((e) => e.id === 'enc:mill')!.left).toMatchObject([{ sent: true, lager: 'Ashfall' }]);
    // Cleared meanwhile, or of a fight that isn't there: nothing to mark, and nothing comes back.
    expect(await encounters.changeLoot('fight:gone', withSent(['bell']))).toBe(true);
  });

  it('goes with the fight when its encounter was deleted', async () => {
    const { encounters } = await fought();
    await encounters.remove('enc:mill');
    await encounters.endFight(open);
    expect(encounters.list.map((e) => e.id)).toEqual(['enc:next']);
  });
});

describe('the area open in two tabs', () => {
  /** Two tabs of one browser, each with its own state, and an encounter both show. */
  async function twoTabs() {
    const one = await fresh();
    await one.load();
    await one.save(newEncounter('enc:mill', 'The mill', new Date('2026-12-01'), CAMPAIGN));
    vi.resetModules();
    const two = await fresh();
    await two.load();
    return { one, two, mill: () => two.list.find((e) => e.id === 'enc:mill')! };
  }

  it('each takes over what the other changes, so neither writes its old copy over it', async () => {
    const { one, two, mill } = await twoTabs();
    await one.save({ ...one.list[0]!, notes: 'They want silver.' });
    await vi.waitFor(() => expect(mill().notes).toBe('They want silver.'));
    await two.save({ ...mill(), name: 'The old mill' });
    await vi.waitFor(() => expect(one.list[0]).toMatchObject({ name: 'The old mill', notes: 'They want silver.' }));
    await one.remove('enc:mill');
    await vi.waitFor(() => expect(two.list).toEqual([]));
  });

  it('knows whether the fight was last changed here or there', async () => {
    const { one, two } = await twoTabs();
    const fight = startFight('fight:1', one.list[0]!, [], () => undefined);
    await one.setFight(fight);
    await vi.waitFor(() => expect(two.fight?.id).toBe('fight:1'));
    expect([one.fightFromElsewhere, two.fightFromElsewhere]).toEqual([false, true]);
    // Another change there that leaves the fight alone says nothing about it.
    await two.save({ ...two.list[0]!, notes: 'Later.' });
    await vi.waitFor(() => expect(one.list[0]?.notes).toBe('Later.'));
    expect(one.fightFromElsewhere).toBe(false);
    await two.setFight({ ...two.fight!, round: 2 });
    await vi.waitFor(() => expect(one.fight?.round).toBe(2));
    expect([one.fightFromElsewhere, two.fightFromElsewhere]).toEqual([true, false]);
  });

  it('a fight that ended stays over, whoever changes it a moment later', async () => {
    const { one, two } = await twoTabs();
    const fight = startFight('fight:1', one.list[0]!, [], () => undefined);
    await one.setFight(fight);
    await vi.waitFor(() => expect(two.fight?.id).toBe('fight:1'));
    await one.endFight(() => false);
    await one.setFight({ ...fight, round: 2 });
    expect(one.fight).toBeNull();
    await vi.waitFor(() => expect(two.fight).toBeNull());
    await two.setFight({ ...fight, round: 3 });
    expect(two.fight).toBeNull();
    // The next one runs as any.
    await two.setFight({ ...fight, id: 'fight:2' });
    await vi.waitFor(() => expect(one.fight?.id).toBe('fight:2'));
  });
});

describe('a write that fails', () => {
  const FAIL = () => Promise.reject(new Error('connection lost'));
  /** The next writes fail, so many times. */
  const failNext = async (times: number) => {
    const { DmStore: Store } = await import('./store.ts');
    const spy = vi.spyOn(Store.prototype, 'change');
    Array.from({ length: times }).forEach(() => spy.mockImplementationOnce(FAIL));
    return spy;
  };
  const started = async () => {
    const encounters = await fresh();
    await encounters.load();
    return encounters;
  };
  const afterReload = () => {
    vi.resetModules();
    return started();
  };
  const other = (id: string) => newEncounter(id, id, new Date(), CAMPAIGN);

  it('is tried again at once on a database opened afresh', async () => {
    const encounters = await started();
    const session = encounters.addSession('Session 1', 'Part');
    await vi.waitFor(async () => expect((await indexedDB.databases()).length).toBe(1));
    const open = vi.spyOn(indexedDB, 'open');
    await failNext(1);
    expect(await encounters.changeSession(session.id, (now) => ({ ...now, title: 'The drowned bell' }))).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(encounters.failed).toBe(false);
    expect((await afterReload()).sessions[0]?.title).toBe('The drowned bell');
  });

  it('keeps the warning until it is written, and goes out with the next one', async () => {
    const encounters = await started();
    await encounters.changeCampaign(encounters.campaign!.id, (now) => now);
    await failNext(2);
    expect(await encounters.save(other('enc:lost'))).toBe(false);
    expect(encounters.failed).toBe(true);
    // A reload for a new version of the app tries it again first.
    expect(await encounters.stored()).toBe(true);
    expect(encounters.failed).toBe(false);
    expect(await encounters.save(other('enc:next'))).toBe(true);
    expect(encounters.failed).toBe(false);
    expect((await afterReload()).list.map((e) => e.id).sort()).toEqual(['enc:lost', 'enc:next']);
  });

  it('that keeps failing keeps the warning, and the others are written all the same', async () => {
    const encounters = await started();
    const { DmStore: Store } = await import('./store.ts');
    const write = Store.prototype.change;
    // One change is too big for the browser, whatever comes after it.
    vi.spyOn(Store.prototype, 'change').mockImplementation(function (this: DmStore, change) {
      return change.encounters?.some((e) => e.id === 'enc:big') ? FAIL() : write.call(this, change);
    });
    await encounters.save(other('enc:big'));
    expect(await encounters.save(other('enc:small'))).toBe(true);
    expect(encounters.failed).toBe(true);
    expect(await encounters.stored()).toBe(false);
    // Opening the area again reads the database and still shows what it doesn't hold.
    await encounters.load();
    expect(encounters.list.map((e) => e.id).sort()).toEqual(['enc:big', 'enc:small']);
    expect(encounters.failed).toBe(true);
    // Made smaller, or deleted: nothing is left to say.
    await encounters.remove('enc:big');
    expect(encounters.failed).toBe(false);
    expect((await afterReload()).list.map((e) => e.id)).toEqual(['enc:small']);
  });

  it('never goes out over something newer', async () => {
    const encounters = await started();
    await encounters.save(other('enc:mill'));
    await failNext(2);
    const old = encounters.save({ ...other('enc:mill'), name: 'Old' });
    const later = encounters.save({ ...other('enc:mill'), name: 'New' });
    await Promise.all([old, later]);
    await encounters.save(other('enc:next'));
    const again = await afterReload();
    expect(again.list.find((e) => e.id === 'enc:mill')?.name).toBe('New');
  });

  it('of the fight is written with the next change, and an ended one stays ended', async () => {
    const encounters = await started();
    const fight = startFight('fight:1', other('enc:mill'), []);
    await failNext(2);
    expect(await encounters.setFight(fight)).toBe(false);
    await encounters.save(other('enc:next'));
    expect(encounters.failed).toBe(false);
    expect((await afterReload()).fight?.id).toBe('fight:1');

    const running = await afterReload();
    await failNext(2);
    expect(await running.endFight(() => true)).toBe(false);
    await running.load();
    expect(running.fight).toBeNull();
    expect((await afterReload()).fight).toBeNull();
  });

  it('of a campaign leaves what belongs to it in it, though that was written already', async () => {
    const encounters = await started();
    const { DmStore: Store } = await import('./store.ts');
    const write = Store.prototype.change;
    let failing = true;
    vi.spyOn(Store.prototype, 'change').mockImplementation(function (this: DmStore, change) {
      return failing && change.campaigns?.length ? FAIL() : write.call(this, change);
    });
    expect(await encounters.addCampaign('The Night Mail')).toBe(false);
    const { id } = encounters.campaign!;
    // Written, while the campaign still isn't: the database is opened afresh for each try at that.
    expect(await encounters.save(newEncounter('enc:coach', 'The coach', new Date(), { id, start: 'all' }))).toBe(true);
    await encounters.load();
    expect(encounters.of(id).map((e) => e.id)).toEqual(['enc:coach']);
    failing = false;
    await encounters.load();
    expect(encounters.failed).toBe(false);
    expect((await afterReload()).of(id).map((e) => e.id)).toEqual(['enc:coach']);
  });

  it('shows the newest when it is written while the area is read', async () => {
    const encounters = await started();
    await encounters.save(other('enc:mill'));
    await failNext(4);
    expect(await encounters.save({ ...other('enc:mill'), name: 'New' })).toBe(false);
    // This read tries it again in vain, and a second one gets it through while the first still has the old list.
    const { DmStore: Store } = await import('./store.ts');
    const read = Store.prototype.encounters;
    vi.spyOn(Store.prototype, 'encounters').mockImplementationOnce(async function (this: DmStore) {
      const old = await read.call(this);
      await encounters.load();
      return old;
    });
    await encounters.load();
    expect(encounters.failed).toBe(false);
    expect(encounters.list.map((e) => e.name)).toEqual(['New']);
  });

  it('of the first read is tried once more', async () => {
    const { DmStore: Store } = await import('./store.ts');
    vi.spyOn(Store.prototype, 'campaigns').mockImplementationOnce(FAIL);
    const encounters = await started();
    expect(encounters.failed).toBe(false);
    expect(encounters.campaigns).toHaveLength(1);
  });
});

describe('loot on its way', () => {
  it('is known until its answer is there, whatever that is', async () => {
    const encounters = await fresh();
    let answer: (ok: boolean) => void = () => undefined;
    const sending = encounters.onTheWay(['t1', 't2'], () => new Promise<boolean>((resolve) => (answer = resolve)));
    const other = encounters.onTheWay(['t3'], () => Promise.reject(new Error('refused')));
    expect(encounters.underway).toEqual(['t1', 't2', 't3']);
    await expect(other).rejects.toThrow('refused');
    expect(encounters.underway).toEqual(['t1', 't2']);
    answer(true);
    expect(await sending).toBe(true);
    expect(encounters.underway).toEqual([]);
  });
});
