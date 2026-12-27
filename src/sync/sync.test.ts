/* eslint-disable ts-patterns/no-magic-numbers -- times and versions are the test data */
// The sync between two devices (sync.svelte.ts): each with its own browser storage (fake-indexeddb), both on one
// stand-in service (test/fake-sync.ts).
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FakeSync } from '../../test/fake-sync.ts';
import { CHARACTER_FORMAT, FORMAT_VERSION } from '../engine/sheet-data.ts';
import type { CharacterData } from '../engine/sheet-data.ts';
import { ui } from '../texts/both.ts';
import { CharacterStore, describeCharacter } from '../store/characters.ts';
import type { StoredCharacter } from '../store/characters.ts';
import { readAccount } from './account.ts';
import type { Lease } from './api.ts';
import { PUSH_LATEST_MS, PUSH_PACE_MS, PUSH_QUIET_MS, Sync } from './sync.svelte.ts';
import type { Clash, SyncHost } from './sync.svelte.ts';

const CODE = 'orbit-hazard-melt-ripple';
const BASE = 'https://sync.test';

const sheetOf = (name: string, hp: string): CharacterData => ({
  format: CHARACTER_FORMAT,
  version: FORMAT_VERSION,
  info: { SheetVersion: '24.2.0' },
  numPages: 6,
  fields: { 'PC Name': { value: name }, 'HP Current': { value: hp }, 'HP Max': { value: '30' } },
});

let clock = Date.parse('2026-11-15T18:00:00Z');
/** A change on a device: a later `updated`, as every save makes. */
const character = (id: string, hp: string, before?: StoredCharacter): StoredCharacter => {
  clock += 60_000;
  const data = sheetOf('Anna', hp);
  const meta = describeCharacter(
    data,
    { files: [], manual: false },
    before?.meta ?? { id, created: '2026-11-01T00:00:00.000Z' },
    new Date(clock),
  );
  return { meta, data };
};

/** One device: its browser storage, its sync, and what the sync told the page. */
class Device {
  store!: CharacterStore;
  sync!: Sync;
  readonly notes: string[] = [];
  readonly lost: Lease[] = [];
  /** For each of `lost`: whether it was taken over (or was open there before this device ever held it). */
  readonly taken: boolean[] = [];
  /** The newer copies that came into the open character, and whether the player is at it (typing) just now. */
  readonly swapped: string[] = [];
  busy = false;
  readonly replaced: string[] = [];
  readonly removed: string[] = [];
  openId: { id: string; editing: boolean } | null = null;
  /** The player's answer when two copies clash, and the clashes asked about. */
  answer: 'here' | 'there' | 'later' = 'there';
  readonly asked: Clash[] = [];
  readonly values = new Map<string, string>();
  host!: SyncHost;

  static async on(service: FakeSync): Promise<Device> {
    const device = new Device();
    device.store = await CharacterStore.open(new IDBFactory());
    const host: SyncHost = {
      store: () => device.store,
      open: () => device.openId,
      changed: async () => undefined,
      replaced: async (id) => void device.replaced.push(id),
      removed: (id) => void device.removed.push(id),
      swap: async (id, _asked, put) => {
        if (device.busy || !(await put())) return false;
        device.swapped.push(id);
        return true;
      },
      lost: (_id, lease, taken) => {
        device.lost.push(lease);
        device.taken.push(taken);
      },
      note: (_kind, text) => void device.notes.push(text),
      pick: async (clash) => {
        device.asked.push(clash);
        return device.answer;
      },
    };
    const storage = {
      getItem: (key: string) => device.values.get(key) ?? null,
      setItem: (key: string, value: string) => void device.values.set(key, value),
      removeItem: (key: string) => void device.values.delete(key),
    };
    device.host = host;
    device.sync = new Sync(host, () => ui.en, service.fetcher, storage, BASE);
    return device;
  }

  async hp(id: string): Promise<string | undefined> {
    const field = (await this.store.get(id))?.data.fields['HP Current'];
    return field ? String(field.value) : undefined;
  }
}

const hostOf = (device: Device): SyncHost => device.host;
/** The device's browser storage, as a new page load would read it. */
const storageOf = (device: Device) => ({
  getItem: (key: string) => device.values.get(key) ?? null,
  setItem: (key: string, value: string) => void device.values.set(key, value),
  removeItem: (key: string) => void device.values.delete(key),
});

let service: FakeSync;

beforeEach(() => {
  service = new FakeSync();
  service.addPlayer('Anna', CODE);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('connecting', () => {
  test('a wrong code is refused, the right one signs in and sends the characters already here', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    expect(await laptop.sync.connect('orbit hazard melt wrong', 'Laptop')).toBe('wrong');
    expect(laptop.sync.on).toBe(false);
    expect(await laptop.sync.connect('Orbit Hazard Melt Ripple', 'Laptop')).toBe('ok');
    expect(laptop.sync.account).toMatchObject({ player: 'Anna', name: 'Laptop' });
    expect(laptop.sync.state).toBe('synced');
    expect(service.characters.get(1)?.get('a')?.version).toBe(1);
    expect(laptop.sync.mark((await laptop.store.list())[0]!)).toBe('synced');
  });

  test('a code at its device cap says how many, and nothing is remembered', async () => {
    service.caps.devices = 1;
    await (await Device.on(service)).sync.connect(CODE, 'Laptop');
    const ipad = await Device.on(service);
    expect(await ipad.sync.connect(CODE, 'iPad')).toEqual({ full: 1 });
    expect(ipad.sync.on).toBe(false);
  });

  test('offline, connecting says so and nothing is remembered', async () => {
    const laptop = await Device.on(service);
    service.offline = true;
    expect(await laptop.sync.connect(CODE, 'Laptop')).toBe('offline');
    expect(laptop.sync.on).toBe(false);
  });

  test('a build without a service keeps a stored code but never uses it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const laptop = await Device.on(service);
    await laptop.sync.connect(CODE, 'Laptop');
    laptop.sync.stop();
    service.log.length = 0;
    const stored = [...laptop.values];

    const none = new Sync(
      { ...hostOf(laptop), store: () => laptop.store },
      () => ui.en,
      service.fetcher,
      storageOf(laptop),
      '',
    );
    expect(none.available).toBe(false);
    expect(none.on).toBe(false);
    expect(none.state).toBe('off');
    none.start();
    await vi.advanceTimersByTimeAsync(120_000);
    none.stop();
    expect(service.log).toEqual([]);
    // Built again with the service, the device is still signed in.
    expect([...laptop.values]).toEqual(stored);
    expect(laptop.sync.available).toBe(true);
  });
});

describe('an invite link', () => {
  test('makes the code on this device, signs it in and syncs; the code works on the next device', async () => {
    service.addCampaign('Ashfall', null, ['Anna']);
    service.addInvite('Anna', 'k7Qm2x-V_9');
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    const joined = await laptop.sync.join('k7Qm2x-V_9', 'Laptop');
    if (typeof joined === 'string') throw new Error(joined);
    expect(joined.player).toBe('Anna');
    expect(joined.campaigns.map((c) => c.name)).toEqual(['Ashfall']);
    expect(laptop.sync.account).toMatchObject({ player: 'Anna', name: 'Laptop', auto: true });
    await vi.waitFor(() => expect(service.characters.get(1)?.get('a')?.version).toBe(1));

    const ipad = await Device.on(service);
    expect(await ipad.sync.connect(joined.code, 'iPad')).toBe('ok');
  });

  test('says whose it is and for which campaigns before it is used, and uses nothing up', async () => {
    service.addPlayer('Mara', 'cedar-falcon-moss-tide');
    service.addCampaign('Ashfall', 'Mara', ['Anna']);
    service.addInvite('Anna', 'k7Qm2x-V_9');
    const laptop = await Device.on(service);
    expect(await laptop.sync.preview('k7Qm2x-V_9')).toMatchObject({
      player: 'Anna',
      campaigns: [{ name: 'Ashfall', gm: 'Mara', leads: false, players: ['Anna'] }],
    });
    expect(await laptop.sync.preview('wrong')).toBe('used');
    expect(typeof (await laptop.sync.join('k7Qm2x-V_9', 'Laptop'))).toBe('object');
    expect(await laptop.sync.preview('k7Qm2x-V_9')).toBe('used');
  });

  test('works once; a device that already has a code is not signed in again', async () => {
    service.addInvite('Anna', 'k7Qm2x-V_9');
    const laptop = await Device.on(service);
    expect(typeof (await laptop.sync.join('k7Qm2x-V_9', 'Laptop'))).toBe('object');
    expect(await (await Device.on(service)).sync.join('k7Qm2x-V_9', 'iPad')).toBe('used');
    service.addInvite('Anna', 'second-link');
    expect(await laptop.sync.join('second-link', 'Laptop')).toBe('signedIn');
    expect(service.invites.has('second-link')).toBe(true);
  });

  test('offline it says so and nothing is remembered', async () => {
    service.addInvite('Anna', 'k7Qm2x-V_9');
    const laptop = await Device.on(service);
    service.offline = true;
    expect(await laptop.sync.join('k7Qm2x-V_9', 'Laptop')).toBe('offline');
    expect(laptop.sync.on).toBe(false);
  });
});

describe('the character cap', () => {
  test('a character over it stays here, unsent, says so once, and goes out once there is room', async () => {
    service.caps.characters = 1;
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.store.put(character('b', '18'));
    await laptop.sync.connect(CODE, 'Laptop');
    // The newest change goes out first: 'b' takes the one place.
    expect(service.characters.get(1)?.get('b')?.version).toBe(1);
    expect(service.characters.get(1)?.has('a')).toBe(false);
    expect(laptop.notes).toEqual([
      'Anna stays on this device only for now: your code already syncs 1 characters, the most there can be. Delete one you no longer need, and it goes out with the next sync.',
    ]);
    // Still here, and still counted as not sent; the next round asks again but says nothing new.
    expect(await laptop.hp('a')).toBe('20');
    await laptop.sync.round(true);
    expect(laptop.notes).toHaveLength(1);
    service.caps.characters = 2;
    await laptop.sync.round(true);
    expect(service.characters.get(1)?.get('a')?.version).toBe(1);
  });
});

describe('the megabytes cap', () => {
  test('a character over it stays here and says why', async () => {
    // One byte, under any save; the stand-in counts the save's bytes as the service does.
    service.caps.megabytes = 0.000001;
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    expect(service.characters.get(1)?.has('a')).toBe(false);
    expect(laptop.notes).toEqual([
      `Anna stays on this device only for now: the characters of your code already take up nearly 0.000001 MB together, the most there can be. Delete one you no longer need or take out big pictures, and it goes out with the next sync.`,
    ]);
    service.caps.megabytes = Infinity;
    await laptop.sync.round(true);
    expect(service.characters.get(1)?.get('a')?.version).toBe(1);
  });
});

describe('two devices', () => {
  test('a character made on the laptop shows on the iPad, and a change on the iPad comes back', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    const made = character('a', '20');
    await laptop.store.put(made);
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    expect(await ipad.hp('a')).toBe('20');

    const changed = character('a', '12', (await ipad.store.get('a'))!);
    await ipad.store.put(changed);
    await ipad.sync.round(false);
    expect(ipad.sync.mark(changed.meta)).toBe('synced');
    await laptop.sync.round(true);
    expect(await laptop.hp('a')).toBe('12');
    expect(laptop.sync.mark((await laptop.store.list())[0]!)).toBe('synced');
    // Nothing lost, so nothing to keep.
    expect(await laptop.store.points('a')).toEqual([]);
  });

  test('both had it before syncing (a backup): the player picks, and keeping this one sends it everywhere', async () => {
    const pc = await Device.on(service);
    const surface = await Device.on(service);
    const older = character('rowan', '20');
    const newer = character('rowan', '7', older);
    await pc.store.put(older);
    await surface.store.put(newer);

    // The PC with the older copy comes first; the Surface asks, and the player keeps the Surface's.
    await pc.sync.connect(CODE, 'PC');
    surface.answer = 'here';
    await surface.sync.connect(CODE, 'Surface');
    expect(surface.asked).toEqual([
      { id: 'rowan', name: 'Anna', here: newer.meta.updated, there: Date.parse(older.meta.updated), device: 'PC' },
    ]);
    expect(await surface.hp('rowan')).toBe('7');
    const kept = await surface.store.points('rowan');
    expect(kept.map((p) => [p.reason, p.data.fields['HP Current']?.value])).toEqual([['sync', '20']]);
    expect(surface.notes).toContain(ui.en.syncKeptTheirs.replace('{name}', 'Anna').replace('{device}', 'PC'));

    // The PC's copy hadn't changed since it went out: it takes the Surface's without asking.
    await pc.sync.round(true);
    expect(pc.asked).toEqual([]);
    expect(await pc.hp('rowan')).toBe('7');
    expect(pc.sync.mark((await pc.store.list())[0]!)).toBe('synced');
    expect(surface.sync.mark((await surface.store.list())[0]!)).toBe('synced');
  });

  test('both had it before syncing: taking the synced copy keeps this one as a restore point', async () => {
    const pc = await Device.on(service);
    const surface = await Device.on(service);
    const older = character('rowan', '20');
    const newer = character('rowan', '7', older);
    await pc.store.put(older);
    await surface.store.put(newer);

    await surface.sync.connect(CODE, 'Surface');
    pc.answer = 'there';
    await pc.sync.connect(CODE, 'PC');
    expect(await pc.hp('rowan')).toBe('7');
    expect((await pc.store.points('rowan')).map((p) => p.data.fields['HP Current']?.value)).toEqual(['20']);
    expect(await surface.store.points('rowan')).toEqual([]);
  });

  test('keeping this one while the other device has it open: asked once, it goes out when that device lets go', async () => {
    const pc = await Device.on(service);
    const surface = await Device.on(service);
    const older = character('rowan', '20');
    await pc.store.put(older);
    await surface.store.put(character('rowan', '7', older));
    await pc.sync.connect(CODE, 'PC');
    await pc.sync.hold('rowan');
    surface.answer = 'here';
    await surface.sync.connect(CODE, 'Surface');
    // Refused (open on the PC): the answer stands, so the next rounds send it instead of asking again.
    await surface.sync.round(true);
    await surface.sync.round(true);
    expect(surface.asked).toHaveLength(1);
    expect(await surface.store.points('rowan')).toHaveLength(1);
    expect(surface.sync.mark((await surface.store.list())[0]!)).toBe('waiting');

    pc.sync.release('rowan');
    await pc.sync.now();
    await surface.sync.round(true);
    expect(surface.asked).toHaveLength(1);
    expect(surface.sync.mark((await surface.store.list())[0]!)).toBe('synced');
    await pc.sync.round(true);
    expect(await pc.hp('rowan')).toBe('7');
  });

  test('"Later" leaves both copies as they are, and doesn’t ask again until the page loads', async () => {
    const pc = await Device.on(service);
    const surface = await Device.on(service);
    const older = character('rowan', '20');
    await pc.store.put(older);
    await surface.store.put(character('rowan', '7', older));
    await pc.sync.connect(CODE, 'PC');
    surface.answer = 'later';
    await surface.sync.connect(CODE, 'Surface');
    await surface.sync.round(true);
    expect(surface.asked).toHaveLength(1);
    expect(await surface.hp('rowan')).toBe('7');
    expect(await surface.store.points('rowan')).toEqual([]);
    await pc.sync.round(true);
    expect(await pc.hp('rowan')).toBe('20');
  });

  test('changed on both while apart: the newer one at the service wins, the other stays as a restore point', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');

    // The laptop is offline and its change waits; the iPad's goes out.
    service.offline = true;
    await laptop.store.put(character('a', '5', (await laptop.store.get('a'))!));
    await laptop.sync.round(false);
    expect(laptop.sync.state).toBe('offline');
    service.offline = false;
    await ipad.store.put(character('a', '15', (await ipad.store.get('a'))!));
    await ipad.sync.round(false);

    // Back online: its save is refused (409), and the next full round keeps its copy as a point.
    await laptop.sync.round(false);
    await laptop.sync.round(false);
    expect(await laptop.hp('a')).toBe('15');
    const points = await laptop.store.points('a');
    expect(points.map((p) => [p.reason, p.data.fields['HP Current']?.value])).toEqual([['sync', '5']]);
    expect(laptop.notes).toEqual([
      'Anna was changed on iPad too. This device’s copy is kept as a restore point (Sheet menu, “Earlier save”).',
    ]);
    expect(laptop.sync.state).toBe('synced');
  });

  test('a delete on one device deletes it on the other; a delete made offline goes out later', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'), character('b', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');

    service.offline = true;
    await laptop.store.delete('a', (await laptop.store.syncRecords()).get('a'));
    await laptop.sync.round(false);
    service.offline = false;
    await laptop.sync.round(false);
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
    expect((await laptop.store.syncRecords()).has('a')).toBe(false);

    await ipad.sync.round(true);
    expect(await ipad.store.get('a')).toBeUndefined();
    expect(await ipad.store.get('b')).toBeDefined();
  });

  /** Deletes a character on a device as the session does: with the note that the service has to hear of it. */
  const deleteOn = async (device: Device, id: string) =>
    device.store.delete(id, (await device.store.syncRecords()).get(id));

  test('deleted here while its save is on its way: it stays deleted, on every device', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.store.put(character('a', '15', (await laptop.store.get('a'))!));
    service.silent = (request) => request === 'PUT /characters/a';
    const round = laptop.sync.round(false);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    await deleteOn(laptop, 'a');
    service.answerHanging();
    await round;
    expect((await laptop.store.syncRecords()).get('a')).toMatchObject({ version: 2, deleted: true });
    await laptop.sync.round(true);
    expect(await laptop.store.get('a')).toBeUndefined();
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
  });

  test('a new character deleted while its first save is on its way does not come back', async () => {
    const laptop = await Device.on(service);
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.store.put(character('a', '20'));
    service.silent = (request) => request === 'PUT /characters/a';
    const round = laptop.sync.round(false);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    await deleteOn(laptop, 'a');
    service.answerHanging();
    await round;
    await laptop.sync.round(true);
    expect(await laptop.store.get('a')).toBeUndefined();
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
  });

  test('a new character deleted in the moment its first save goes out does not come back', async () => {
    const laptop = await Device.on(service);
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.store.put(character('a', '20'));
    service.silent = (request) => request === 'PUT /characters/a';
    const round = laptop.sync.round(false);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    // The list was read before the save was noted: no record to mark.
    await laptop.store.delete('a');
    service.answerHanging();
    await round;
    await laptop.sync.round(true);
    expect(await laptop.store.get('a')).toBeUndefined();
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
  });

  test('deleted here while a newer copy is coming in: it stays deleted', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    await ipad.store.put(character('a', '7', (await ipad.store.get('a'))!));
    await ipad.sync.round(false);
    service.silent = (request) => request === 'GET /characters/a';
    const round = laptop.sync.round(true);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    await deleteOn(laptop, 'a');
    service.answerHanging();
    await round;
    expect(await laptop.store.get('a')).toBeUndefined();
    await laptop.sync.round(true);
    expect(await laptop.store.get('a')).toBeUndefined();
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
  });

  test('a delete the service had no time for ("too many requests") is said again', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await deleteOn(laptop, 'a');
    const handle = service.handle.bind(service);
    service.handle = (method, ...rest) =>
      method === 'DELETE' ? { status: 429, body: { error: 'too many requests' } } : handle(method, ...rest);
    await laptop.sync.round(false);
    service.handle = handle;
    await laptop.sync.round(true);
    expect(await laptop.store.get('a')).toBeUndefined();
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
    expect((await laptop.store.syncRecords()).has('a')).toBe(false);
  });

  test('a delete against a copy another device saved meanwhile: the change wins', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    await ipad.store.put(character('a', '7', (await ipad.store.get('a'))!));
    await ipad.sync.round(false);
    await deleteOn(laptop, 'a');
    await laptop.sync.round(false);
    await laptop.sync.round(true);
    expect(await laptop.hp('a')).toBe('7');
  });

  /** The service gets the next saves, but its answers are lost on the way back. */
  function loseAnswers(): () => void {
    const handle = service.handle.bind(service);
    service.handle = (method, ...rest) => {
      const reply = handle(method, ...rest);
      if (method === 'PUT') throw new TypeError('answer lost');
      return reply;
    };
    return () => (service.handle = handle);
  }

  test('a save whose answer got lost is recognised as this device’s own: no question', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.store.put(character('a', '15', (await laptop.store.get('a'))!));
    const found = loseAnswers();
    await laptop.sync.round(false);
    found();
    await laptop.sync.round(true);
    expect(laptop.asked).toEqual([]);
    expect(laptop.sync.state).toBe('synced');
    expect((await laptop.store.syncRecords()).get('a')).toEqual({
      version: 2,
      pushed: (await laptop.store.get('a'))?.meta.updated,
    });
  });

  test('the first save of a new character with a lost answer, and played on: no question either', async () => {
    const laptop = await Device.on(service);
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.store.put(character('a', '20'));
    const found = loseAnswers();
    await laptop.sync.round(false);
    found();
    await laptop.store.put(character('a', '15', (await laptop.store.get('a'))!));
    await laptop.sync.round(true);
    expect(laptop.asked).toEqual([]);
    expect(service.characters.get(1)?.get('a')?.version).toBe(2);
    expect(laptop.sync.state).toBe('synced');
  });

  test('a lost answer, then deleted on another device that had that save: it goes here too', async () => {
    const [laptop, ipad] = [await Device.on(service), await Device.on(service)];
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    await laptop.store.put(character('a', '15', (await laptop.store.get('a'))!));
    const found = loseAnswers();
    await laptop.sync.round(false);
    found();
    await ipad.sync.round(true);
    await ipad.store.delete('a', (await ipad.store.syncRecords()).get('a'));
    await ipad.sync.round(false);
    await laptop.sync.round(true);
    expect(await laptop.store.get('a')).toBeUndefined();
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
  });

  test('a lost answer while the character is open: what is played on still reaches the service', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.sync.hold('a');
    laptop.openId = { id: 'a', editing: true };
    await laptop.sync.round(true);
    const play = async (hp: string) => {
      await laptop.store.put(character('a', hp, (await laptop.store.get('a'))!));
      await laptop.sync.round(false);
    };
    const found = loseAnswers();
    // The first of these reaches the service; the next ones are refused as older, and that answer is lost too.
    await play('15');
    await play('12');
    found();
    await play('9');
    await laptop.sync.round(true);
    expect((service.characters.get(1)?.get('a')?.meta as { updated: string }).updated).toBe(
      (await laptop.store.get('a'))?.meta.updated,
    );
    expect(laptop.asked).toEqual([]);
    laptop.sync.release('a');
  });

  test('a lost answer, then a save from another device: that is a real question', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    await laptop.store.put(character('a', '15', (await laptop.store.get('a'))!));
    const found = loseAnswers();
    await laptop.sync.round(false);
    found();
    await ipad.sync.round(true);
    await ipad.store.put(character('a', '7', (await ipad.store.get('a'))!));
    await ipad.sync.round(false);
    await laptop.store.put(character('a', '12', (await laptop.store.get('a'))!));
    laptop.answer = 'later';
    await laptop.sync.round(true);
    expect(laptop.asked).toMatchObject([{ id: 'a', device: 'iPad' }]);
  });

  test('one character that can’t be read doesn’t keep the others from syncing', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'), character('b', '20'), character('c', '20'));
    const get = laptop.store.get.bind(laptop.store);
    laptop.store.get = (id) => (id === 'b' ? Promise.reject(new Error('broken')) : get(id));
    await laptop.sync.connect(CODE, 'Laptop');
    expect([...(service.characters.get(1)?.keys() ?? [])].sort()).toEqual(['a', 'c']);
    expect(laptop.sync.state).toBe('waiting');
  });

  test('signed in again after "Forget this device" with auto sync off: it syncs by itself without a reload', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const laptop = await Device.on(service);
    await laptop.sync.connect(CODE, 'Laptop');
    laptop.sync.setAuto(false);
    // The page loads with auto sync off.
    laptop.sync.start();
    expect(await laptop.sync.forgetThisDevice()).toBe('ok');
    await laptop.sync.connect(CODE, 'Laptop');
    service.log.length = 0;
    vi.advanceTimersByTime(60_000);
    await vi.waitFor(() => expect(service.log).toContain('GET /characters'));
    laptop.sync.stop();
  });

  test('changes go out at most every few seconds, however often the character is saved', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    service.log.length = 0;
    // Four saves a second apart, as quick taps on the hit points make them.
    const current = await ['19', '18', '17', '16'].reduce(
      async (before, hp) => {
        const next = character('a', hp, await before);
        await laptop.store.put(next);
        laptop.sync.changed();
        await vi.advanceTimersByTimeAsync(1_000);
        return next;
      },
      Promise.resolve((await laptop.store.get('a'))!),
    );
    const puts = () => service.log.filter((line) => line.startsWith('PUT'));
    expect(puts()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(PUSH_PACE_MS);
    // The round packs the sheet with the platform's streams, which run on real time.
    vi.useRealTimers();
    await vi.waitFor(() => expect(laptop.sync.state).toBe('synced'));
    expect(puts()).toHaveLength(1);
    expect(await service.characters.get(1)?.get('a')?.meta).toMatchObject({ updated: current.meta.updated });
  });
});

describe('waiting for a quiet moment', () => {
  /** A connected device whose pushes are only counted, by the fake clock's time in ms since the first change. */
  async function counted(service: FakeSync) {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    // Well past the pace after connecting, so only the quiet wait counts.
    await vi.advanceTimersByTimeAsync(PUSH_PACE_MS * 2);
    const start = Date.now();
    const pushes: number[] = [];
    vi.spyOn(laptop.sync, 'round').mockImplementation(() => {
      pushes.push(Date.now() - start);
      return Promise.resolve();
    });
    return { sync: laptop.sync, pushes };
  }

  test('a change goes out once nothing changed for a moment, and each change starts that wait again', async () => {
    const { sync, pushes } = await counted(service);
    sync.changed();
    await vi.advanceTimersByTimeAsync(PUSH_QUIET_MS - 500);
    sync.changed();
    await vi.advanceTimersByTimeAsync(PUSH_QUIET_MS - 500);
    expect(pushes).toEqual([]);
    await vi.advanceTimersByTimeAsync(500);
    expect(pushes).toEqual([2 * PUSH_QUIET_MS - 500]);
  });

  test('while someone keeps tapping, the changes still go out at the latest time', async () => {
    const { sync, pushes } = await counted(service);
    for (let at = 0; at < PUSH_LATEST_MS + 2_000; at += 1_000) {
      sync.changed();
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(pushes[0]).toBe(PUSH_LATEST_MS);
  });
});

describe('open on another device', () => {
  test('the second device is told who has it; Take over moves it, and the first learns at its renewal', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');

    expect(await laptop.sync.hold('a')).toEqual({ held: true });
    const asked = await ipad.sync.hold('a');
    expect(asked).toMatchObject({ held: false, lease: { device: 'Laptop' } });
    await ipad.sync.round(true);
    expect(ipad.sync.heldElsewhere('a')).toMatchObject({ device: 'Laptop' });

    expect(await ipad.sync.hold('a', true)).toEqual({ held: true });
    await vi.advanceTimersByTimeAsync(45_000);
    expect(laptop.lost).toMatchObject([{ device: 'iPad' }]);
  });

  test('taken over elsewhere: the next push already tells the first device, before its renewal', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    await laptop.sync.hold('a');
    await ipad.sync.hold('a', true);
    // Typed on the laptop a moment after the iPad took over: the push is refused (423) and says by whom.
    await laptop.store.put(character('a', '12', (await laptop.store.get('a'))!));
    await laptop.sync.round(false);
    expect(laptop.lost).toMatchObject([{ device: 'iPad' }]);
    // The laptop renews no more (it would only be refused again): the one hold after 45 s is the iPad's.
    const holds = (): number => service.log.filter((line) => line === 'POST /characters/a/lease').length;
    const before = holds();
    await vi.advanceTimersByTimeAsync(45_000);
    expect(holds()).toBe(before + 1);
    expect(laptop.lost).toHaveLength(1);
  });

  test('closing sends the last change before it lets go, so the next device opens the newest copy', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    await laptop.sync.hold('a');
    await laptop.store.put(character('a', '4', (await laptop.store.get('a'))!));
    // As Session.close(): the round first, then the release.
    void laptop.sync.now(true);
    laptop.sync.release('a');
    await vi.waitFor(() => expect(service.log).toContain('DELETE /characters/a/lease'));
    const log = service.log.join('\n');
    expect(log.lastIndexOf('PUT /characters/a')).toBeLessThan(log.lastIndexOf('DELETE /characters/a/lease'));
    expect(await ipad.sync.hold('a')).toEqual({ held: true });
    await ipad.sync.round(true);
    expect(await ipad.hp('a')).toBe('4');
  });

  test("opened again here before the release went out: the lease stays this device's", async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.sync.hold('a');
    void laptop.sync.now(true);
    laptop.sync.release('a');
    await laptop.sync.hold('a');
    await laptop.sync.round(false);
    expect(service.log).not.toContain('DELETE /characters/a/lease');
    laptop.sync.release('a');
  });

  test('closing lets go at once, so the next device opens it without asking', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    await laptop.sync.hold('a');
    laptop.sync.release('a');
    await vi.waitFor(() => expect(service.log).toContain('DELETE /characters/a/lease'));
    expect(await ipad.sync.hold('a')).toEqual({ held: true });
  });

  test('offline, a character still opens for changes', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    service.offline = true;
    expect(await laptop.sync.hold('a')).toEqual({ held: false, offline: true });
    laptop.sync.release('a');
  });

  test('a character shown read-only gets the newer copy when the device that has it saves', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    ipad.openId = { id: 'a', editing: false };
    await laptop.store.put(character('a', '3', (await laptop.store.get('a'))!));
    await laptop.sync.round(false);
    await ipad.sync.round(true);
    expect(await ipad.hp('a')).toBe('3');
    expect(ipad.replaced).toEqual(['a']);
  });
});

describe('on a bad line: requests without an answer', () => {
  /** The laptop has character "a" synced; the iPad saved a newer copy of it meanwhile (when `newer`). */
  async function laptopBehind(newer = true): Promise<{ laptop: Device; ipad: Device }> {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    if (newer) {
      await ipad.store.put(character('a', '7', (await ipad.store.get('a'))!));
      await ipad.sync.round(false);
    }
    return { laptop, ipad };
  }
  /** Lets go of a lease request that hangs, without waiting for the patience in real time. */
  const holdBriefly = (device: Device, id: string) => device.sync.hold(id, false, 10);

  test('a lease that gets no answer lets the character open after a moment, unchecked', async () => {
    const { laptop } = await laptopBehind();
    service.silent = true;
    expect(await holdBriefly(laptop, 'a')).toEqual({ held: false, offline: true });
    expect(laptop.sync.unchecked).toBe('a');
    service.loseHanging();
    laptop.sync.release('a');
    expect(laptop.sync.unchecked).toBeNull();
  });

  test('the answer comes later: the newer copy swaps in while nothing changed here', async () => {
    const { laptop } = await laptopBehind();
    service.silent = true;
    await holdBriefly(laptop, 'a');
    laptop.openId = { id: 'a', editing: true };
    service.answerHanging();
    await vi.waitFor(() => expect(laptop.swapped).toEqual(['a']));
    await vi.waitFor(() => expect(laptop.sync.unchecked).toBeNull());
    expect(await laptop.hp('a')).toBe('7');
    expect(laptop.asked).toEqual([]);
    laptop.sync.release('a');
  });

  test('the answer comes later: changed here meanwhile, the player picks the copy', async () => {
    const { laptop } = await laptopBehind();
    service.silent = true;
    await holdBriefly(laptop, 'a');
    laptop.openId = { id: 'a', editing: true };
    await laptop.store.put(character('a', '15', (await laptop.store.get('a'))!));
    laptop.answer = 'here';
    service.answerHanging();
    await vi.waitFor(() => expect(laptop.sync.unchecked).toBeNull());
    expect(laptop.asked).toHaveLength(1);
    expect(laptop.swapped).toEqual([]);
    expect(await laptop.hp('a')).toBe('15');
    expect(service.characters.get(1)?.get('a')?.version).toBe(3);
    laptop.sync.release('a');
  });

  test('while the player is at the sheet the newer copy waits, and nothing here is overwritten', async () => {
    const { laptop } = await laptopBehind();
    service.silent = true;
    await holdBriefly(laptop, 'a');
    laptop.openId = { id: 'a', editing: true };
    laptop.busy = true;
    service.answerHanging();
    await vi.waitFor(() => expect(service.log.at(-1)).toBe('GET /characters/a'));
    await laptop.sync.round(false);
    expect(await laptop.hp('a')).toBe('20');
    expect(laptop.sync.unchecked).toBe('a');
    laptop.busy = false;
    await laptop.sync.round(true);
    expect(await laptop.hp('a')).toBe('7');
    expect(laptop.sync.unchecked).toBeNull();
    laptop.sync.release('a');
  });

  test('a download still on its way when the character opens never slips under the open sheet', async () => {
    const { laptop } = await laptopBehind();
    service.silent = (request) => request === 'GET /characters/a';
    const round = laptop.sync.round(true);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    laptop.openId = { id: 'a', editing: true };
    laptop.busy = true;
    service.answerHanging();
    await round;
    // The old copy stays with its old version: a save from here is then a clash, not a silent overwrite.
    expect(await laptop.hp('a')).toBe('20');
    expect((await laptop.store.syncRecords()).get('a')?.version).toBe(1);
  });

  test('a change saved while the newer copy was on its way is not overwritten by it', async () => {
    const { laptop } = await laptopBehind();
    await laptop.sync.hold('a');
    laptop.openId = { id: 'a', editing: true };
    service.silent = (request) => request === 'GET /characters/a';
    const round = laptop.sync.round(true);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    await laptop.store.put(character('a', '15', (await laptop.store.get('a'))!));
    service.answerHanging();
    await round;
    expect(await laptop.hp('a')).toBe('15');
    expect(laptop.swapped).toEqual([]);
    laptop.sync.release('a');
  });

  test('a character that opens in the moment a newer copy is written keeps the copy it read', async () => {
    const { laptop } = await laptopBehind();
    const records = laptop.store.syncRecords.bind(laptop.store);
    let downloaded = false;
    laptop.store.syncRecords = () => {
      downloaded = service.log.at(-1) === 'GET /characters/a';
      if (downloaded) laptop.openId = { id: 'a', editing: true };
      return records();
    };
    await laptop.sync.round(true);
    expect(downloaded).toBe(true);
    expect(await laptop.hp('a')).toBe('20');
    expect((await records()).get('a')?.version).toBe(1);
  });

  test('deleted on another device, but changed here while the round was under way: it stays, and goes out', async () => {
    const { laptop, ipad } = await laptopBehind(false);
    const others = ['0', 'z'];
    await laptop.store.put(...others.map((id) => character(id, '3')));
    await laptop.sync.round(true);
    await ipad.sync.round(true);
    // The iPad saves the others again (their copies come in around the delete) and deletes "a".
    for (const id of others) await ipad.store.put(character(id, '4', (await ipad.store.get(id))!));
    await ipad.store.delete('a', (await ipad.store.syncRecords()).get('a'));
    await ipad.sync.round(false);
    service.silent = (request) => /^GET .characters.[0z]$/.test(request);
    const round = laptop.sync.round(true);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    laptop.openId = { id: 'a', editing: true };
    const before = await laptop.store.get('a');
    if (before) await laptop.store.put(character('a', '15', before));
    service.answerHanging();
    await round;
    expect(before).toBeDefined();
    expect(laptop.removed).toEqual([]);
    expect(await laptop.hp('a')).toBe('15');
    await laptop.sync.round(false);
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(false);
  });

  test('open on another device, learnt late: read only from then on, not "taken over"', async () => {
    const { laptop, ipad } = await laptopBehind(false);
    await ipad.sync.hold('a');
    service.silent = true;
    await holdBriefly(laptop, 'a');
    laptop.openId = { id: 'a', editing: true };
    service.answerHanging();
    await vi.waitFor(() => expect(laptop.lost).toMatchObject([{ device: 'iPad' }]));
    expect(laptop.taken).toEqual([false]);
    ipad.sync.release('a');
  });

  test('closed before the lease request got an answer: it is let go after it, not before', async () => {
    const { laptop, ipad } = await laptopBehind(false);
    service.silent = true;
    await holdBriefly(laptop, 'a');
    laptop.sync.release('a');
    service.answerHanging();
    await vi.waitFor(() => expect(service.log.at(-1)).toBe('DELETE /characters/a/lease'));
    expect(await ipad.sync.hold('a')).toEqual({ held: true });
    ipad.sync.release('a');
  });

  test('another character opened instead: the first one is let go', async () => {
    const { laptop, ipad } = await laptopBehind(false);
    service.silent = true;
    await holdBriefly(laptop, 'a');
    service.answerHanging();
    await laptop.sync.hold('b');
    await vi.waitFor(() => expect(service.log).toContain('DELETE /characters/a/lease'));
    expect(await ipad.sync.hold('a')).toEqual({ held: true });
    laptop.sync.release('b');
    ipad.sync.release('a');
  });

  test('rounds that wait behind a stuck one become one', async () => {
    const { laptop } = await laptopBehind(false);
    service.log.length = 0;
    service.silent = true;
    const stuck = laptop.sync.round(true);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    const rounds = [stuck, laptop.sync.round(false), laptop.sync.round(true), laptop.sync.round(false)];
    service.answerHanging();
    await Promise.all(rounds);
    expect(service.log.filter((line) => line === 'GET /characters')).toHaveLength(2);
  });
});

describe('auto sync off', () => {
  /** A PC and a Surface both with character 'a' synced, and the PC's switch off. */
  async function apart(): Promise<{ pc: Device; surface: Device }> {
    const pc = await Device.on(service);
    const surface = await Device.on(service);
    await pc.store.put(character('a', '20'));
    await pc.sync.connect(CODE, 'PC');
    await surface.sync.connect(CODE, 'Surface');
    pc.sync.setAuto(false);
    service.log.length = 0;
    return { pc, surface };
  }
  const tryOut = async (device: Device, hp: string): Promise<void> => {
    await device.store.put(character('a', hp, (await device.store.get('a'))!));
    device.sync.changed();
  };

  test('a change stays on this device: no push, no round, and the switch is remembered', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const { pc } = await apart();
    expect(pc.sync.state).toBe('manual');
    await tryOut(pc, '3');
    await vi.advanceTimersByTimeAsync(PUSH_PACE_MS + 120_000);
    await pc.sync.now(true);
    await pc.sync.round(true);
    expect(service.log).toEqual([]);
    expect(pc.sync.mark((await pc.store.list())[0]!)).toBe('waiting');
    expect(await service.characters.get(1)?.get('a')?.version).toBe(1);

    // The next visit starts with the switch off and asks the service nothing.
    const again = new Sync({ ...hostOf(pc), store: () => pc.store }, () => ui.en, service.fetcher, storageOf(pc), BASE);
    expect(again.auto).toBe(false);
    expect(again.state).toBe('manual');
    again.start();
    await vi.advanceTimersByTimeAsync(120_000);
    again.stop();
    expect(service.log).toEqual([]);
  });

  test('opening a character holds no lease, so the other device opens it without asking', async () => {
    const { pc, surface } = await apart();
    expect(await pc.sync.hold('a')).toEqual({ held: true });
    expect(service.log).toEqual([]);
    expect(await surface.sync.hold('a')).toEqual({ held: true });
  });

  test('"Sync now" sends a change, or keeps it here, or takes the synced copy instead', async () => {
    const { pc, surface } = await apart();
    await tryOut(pc, '3');
    expect(await pc.sync.waiting()).toMatchObject([{ id: 'a', name: 'Anna', known: true }]);

    // Kept here: nothing goes out and nothing comes in, though the Surface changed it meanwhile.
    await tryOut(surface, '15');
    await surface.sync.round(false);
    await pc.sync.syncNow({ a: 'keep' });
    expect(await pc.hp('a')).toBe('3');
    expect(pc.asked).toEqual([]);
    expect(await service.characters.get(1)?.get('a')?.data).toBeDefined();
    expect(pc.sync.lastSync).not.toBeNull();
    expect(pc.sync.state).toBe('manual');

    // Take the synced copy: the Surface's comes in, the try-out stays as a restore point.
    await pc.sync.syncNow({ a: 'take' });
    expect(await pc.hp('a')).toBe('15');
    expect((await pc.store.points('a')).map((p) => [p.reason, p.data.fields['HP Current']?.value])).toEqual([
      ['sync', '3'],
    ]);
    expect(pc.sync.mark((await pc.store.list())[0]!)).toBe('synced');
    expect(await pc.sync.waiting()).toEqual([]);

    // Send it: goes out like an automatic push.
    await tryOut(pc, '9');
    await pc.sync.syncNow();
    await surface.sync.round(true);
    expect(await surface.hp('a')).toBe('9');
  });

  test('"Sync now" while the other device has it open says why the change still waits', async () => {
    const { pc, surface } = await apart();
    await tryOut(pc, '3');
    await surface.sync.hold('a');
    await pc.sync.syncNow();
    expect(pc.notes).toContain(ui.en.syncWaitsOpenOn.replace('{name}', 'Anna').replace('{device}', 'Surface'));
    expect(pc.sync.mark((await pc.store.list())[0]!)).toBe('waiting');
  });

  test('"Take the synced copy" when there is none left (deleted on the other device): it stays here, not sent', async () => {
    const { pc, surface } = await apart();
    await tryOut(pc, '3');
    await surface.store.delete('a', (await surface.store.syncRecords()).get('a'));
    await surface.sync.round(false);
    await pc.sync.syncNow({ a: 'take' });
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
    expect(await pc.hp('a')).toBe('3');
    // The window no longer offers to take it; sending it would bring it back, as any change does.
    expect(await pc.sync.waiting()).toMatchObject([{ id: 'a', known: false }]);
  });

  test('forgetting the device sends no try-out: it says to "Sync now" first', async () => {
    const { pc } = await apart();
    await tryOut(pc, '3');
    expect(await pc.sync.forgetThisDevice()).toBe('kept');
    expect(pc.sync.on).toBe(true);
    expect(await service.characters.get(1)?.get('a')?.version).toBe(1);
    expect(await pc.hp('a')).toBe('3');
  });

  test('no "open on …" from the last Sync now: leases are live news, and none come in while off', async () => {
    const { pc, surface } = await apart();
    await surface.sync.hold('a');
    await pc.sync.syncNow();
    expect(pc.sync.heldElsewhere('a')).toBeNull();
  });

  test('another tab of the same browser follows the switch, so it stops sending too', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const pc = await Device.on(service);
    await pc.store.put(character('a', '20'));
    await pc.sync.connect(CODE, 'PC');
    const tab = new Sync({ ...hostOf(pc), store: () => pc.store }, () => ui.en, service.fetcher, storageOf(pc), BASE);
    tab.start();
    await vi.advanceTimersByTimeAsync(0);
    pc.sync.setAuto(false);
    tab.followStoredAccount();
    expect(tab.auto).toBe(false);
    expect(tab.state).toBe('manual');
    service.log.length = 0;
    await tryOut(pc, '3');
    tab.changed();
    await vi.advanceTimersByTimeAsync(PUSH_PACE_MS + 120_000);
    expect(service.log).toEqual([]);

    pc.sync.setAuto(true);
    tab.followStoredAccount();
    expect(tab.auto).toBe(true);
    tab.stop();
    pc.sync.stop();
  });

  test('back on, it syncs at once', async () => {
    const { pc, surface } = await apart();
    await tryOut(surface, '15');
    await surface.sync.round(false);
    pc.sync.setAuto(true);
    await vi.waitFor(async () => expect(await pc.hp('a')).toBe('15'));
    pc.sync.stop();
    expect(pc.sync.auto).toBe(true);
  });
});

describe('auto sync back on', () => {
  /** The PC with its switch off and a try-out of 'a' that the player wants to give up for the synced copy. */
  async function givingUp(): Promise<{ pc: Device; surface: Device }> {
    const pc = await Device.on(service);
    const surface = await Device.on(service);
    await pc.store.put(character('a', '20'));
    await pc.sync.connect(CODE, 'PC');
    await surface.sync.connect(CODE, 'Surface');
    pc.sync.setAuto(false);
    await pc.store.put(character('a', '3', (await pc.store.get('a'))!));
    return { pc, surface };
  }

  test('with the choices made, it syncs by itself again', async () => {
    const { pc } = await givingUp();
    await pc.sync.switchOn({ a: 'take' });
    expect(pc.sync.auto).toBe(true);
    expect(await pc.hp('a')).toBe('20');
    pc.sync.stop();
  });

  test('without an answer it stays off, so changes given up never go out with the next round', async () => {
    const { pc } = await givingUp();
    service.offline = true;
    await pc.sync.switchOn({ a: 'take' });
    expect(pc.sync.auto).toBe(false);
    expect(pc.notes).toEqual([ui.en.syncStillOff]);

    service.offline = false;
    await pc.sync.round(true);
    expect(service.characters.get(1)?.get('a')?.version).toBe(1);
    // The player is asked again: the choice wasn't carried out.
    expect(await pc.sync.waiting()).toMatchObject([{ id: 'a', known: true }]);
  });

  test('stays off when the copy to take is gone meanwhile (deleted on the other device)', async () => {
    const { pc, surface } = await givingUp();
    await surface.store.delete('a', (await surface.store.syncRecords()).get('a'));
    await surface.sync.round(false);
    await pc.sync.switchOn({ a: 'take' });
    expect(pc.sync.auto).toBe(false);
    expect(pc.notes).toEqual([ui.en.syncStillOff]);
    expect(service.characters.get(1)?.get('a')?.deleted).toBe(true);
  });
});

describe('two tabs of one browser', () => {
  /** A tab left open, whose device was forgotten elsewhere, and another tab where the player signed in again since. */
  async function signedInAgain(): Promise<{ old: Device; tab: Sync }> {
    const old = await Device.on(service);
    await old.store.put(character('a', '20'));
    await old.sync.connect(CODE, 'PC');
    const surface = await Device.on(service);
    await surface.sync.connect(CODE, 'Surface');
    const forgotten = old.sync.account!.device;
    await surface.sync.forgetDevice(forgotten);
    old.values.clear();
    const tab = new Sync(
      { ...hostOf(old), store: () => old.store },
      () => ui.en,
      service.fetcher,
      storageOf(old),
      BASE,
    );
    expect(await tab.connect(CODE, 'PC')).toBe('ok');
    return { old, tab };
  }

  test('an old tab that finds itself signed out leaves the newer sign-in alone, and says so', async () => {
    const { old, tab } = await signedInAgain();
    await old.sync.round(true);
    expect(old.sync.on).toBe(false);
    expect(old.notes).toEqual([ui.en.syncSignedInElsewhere]);
    expect(readAccount(storageOf(old))?.token).toBe(tab.account!.token);
  });

  test('its auto sync switch and "Sync now" don’t write the old sign-in back', async () => {
    const { old, tab } = await signedInAgain();
    old.sync.setAuto(false);
    expect(readAccount(storageOf(old))).toMatchObject({ token: tab.account!.token, auto: true });
  });

  test('"Forget this device" there keeps the characters: they belong to the newer sign-in', async () => {
    const { old, tab } = await signedInAgain();
    expect(await old.sync.forgetThisDevice()).toBe('elsewhere');
    expect(await old.store.get('a')).toBeDefined();
    expect(readAccount(storageOf(old))?.token).toBe(tab.account!.token);
  });
});

describe('devices', () => {
  test('a device forgotten elsewhere is signed out at its next round, and keeps its characters', async () => {
    const laptop = await Device.on(service);
    const ipad = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await ipad.sync.connect(CODE, 'iPad');
    const list = await laptop.sync.listDevices();
    expect(list?.map((d) => [d.name, d.current]).sort()).toEqual([
      ['Laptop', true],
      ['iPad', false],
    ]);
    const other = list!.find((d) => !d.current)!;
    expect(await laptop.sync.forgetDevice(other.id)).toBe(true);
    await ipad.sync.round(true);
    expect(ipad.sync.on).toBe(false);
    expect(ipad.notes[0]).toContain('no longer syncs');
    expect(await ipad.store.get('a')).toBeDefined();
  });

  test('forgetting this device sends what waits, signs out and takes the synced characters out of this browser', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.store.put(character('a', '9', (await laptop.store.get('a'))!));
    expect(await laptop.sync.forgetThisDevice()).toBe('ok');
    expect(laptop.sync.on).toBe(false);
    expect(await laptop.store.list()).toEqual([]);
    expect(service.devices).toHaveLength(0);
    expect(service.characters.get(1)?.get('a')?.version).toBe(2);
  });

  test('offline, forgetting this device does nothing while changes wait', async () => {
    const laptop = await Device.on(service);
    await laptop.store.put(character('a', '20'));
    await laptop.sync.connect(CODE, 'Laptop');
    await laptop.store.put(character('a', '9', (await laptop.store.get('a'))!));
    service.offline = true;
    expect(await laptop.sync.forgetThisDevice()).toBe('offline');
    expect(laptop.sync.on).toBe(true);
    expect(await laptop.hp('a')).toBe('9');
  });
});
