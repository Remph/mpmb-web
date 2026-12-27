/* eslint-disable ts-patterns/no-magic-numbers -- times and hit points are the test data */
// The app's sync (src/sync/) against the real service (server/) on a real MySQL or MariaDB, so the app and the
// service can't drift apart while each passes its own tests against a stand-in. Runs, like server/sync.test.ts,
// only when TEST_DB_HOST, TEST_DB_USER and TEST_DB_PASSWORD reach a database server, with its own empty database
// in TEST_APP_DB_NAME (not server/sync.test.ts's: test files run side by side and wipe their tables). The Lager
// too: what the app shows at once (applyOps) must be what the service then answers.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { IDBFactory } from 'fake-indexeddb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { service } from '../server/app.ts';
import { connect, type Db } from '../server/db.ts';
import { CHARACTER_FORMAT, FORMAT_VERSION } from '../src/engine/sheet-data.ts';
import type { CharacterData } from '../src/engine/sheet-data.ts';
import { ui } from '../src/texts/both.ts';
import { CharacterStore, describeCharacter } from '../src/store/characters.ts';
import type { StoredCharacter } from '../src/store/characters.ts';
import { Sync } from '../src/sync/sync.svelte.ts';
import { SyncApi, type Lease } from '../src/sync/api.ts';
import { LagerStore } from '../src/lager/lager.svelte.ts';
import type { Lager, Op } from '../src/lager/lager.ts';
import type { Offer } from '../src/offers/protocol.ts';
import { FakeSync } from './fake-sync.ts';

const env = process.env;
const settings = {
  DB_HOST: env.TEST_DB_HOST,
  DB_NAME: env.TEST_APP_DB_NAME,
  DB_USER: env.TEST_DB_USER,
  DB_PASSWORD: env.TEST_DB_PASSWORD,
};
const ADMIN = 'admin secret';
const TABLES = [
  'turns',
  'offer_replies',
  'offers',
  'invites',
  'campaign_players',
  'lager_requests',
  'lager_items',
  'lager_groups',
  'lager',
  'characters',
  'devices',
  'attempts',
  'campaigns',
  'player_groups',
  'players',
  'schema_version',
];
const ID = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';

let db: Db;
let server: Server;
let base: string;

/** Adds a player on the admin page and returns the code it shows once. */
async function addPlayer(name: string): Promise<string> {
  const res = await fetch(`${base}/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept-Language': 'en' },
    body: new URLSearchParams({ password: ADMIN, addPlayer: '1', 'playerName-1': name, 'join-1': '1' }).toString(),
  });
  const page = await res.text();
  const start = page.indexOf('#/join/') + '#/join/'.length;
  const invite = page.slice(start, page.indexOf('<', start));
  // The link makes the code on a device; that device is forgotten again, so the test's own sign-ins are the only ones.
  const joined = await fetch(`${base}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ invite, device: 'Invite' }),
  });
  const { code, token, device } = (await joined.json()) as { code: string; token: string; device: number };
  await fetch(`${base}/devices/${device}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  return code;
}

let clock = Date.parse('2026-11-15T18:00:00Z');
const anna = (hp: string, before?: StoredCharacter): StoredCharacter => {
  clock += 60_000;
  const data: CharacterData = {
    format: CHARACTER_FORMAT,
    version: FORMAT_VERSION,
    info: { SheetVersion: '24.2.0' },
    numPages: 6,
    fields: { 'PC Name': { value: 'Anna' }, 'HP Current': { value: hp } },
  };
  const meta = describeCharacter(
    data,
    { files: [], manual: false },
    before?.meta ?? { id: ID, created: '2026-11-01T00:00:00Z' },
    new Date(clock),
  );
  return { meta, data };
};

/** A device: its own browser storage and sync, on the real service. */
async function device(): Promise<{ store: CharacterStore; sync: Sync; lost: Lease[]; notes: string[] }> {
  const store = await CharacterStore.open(new IDBFactory());
  const lost: Lease[] = [];
  const notes: string[] = [];
  const values = new Map<string, string>();
  const sync = new Sync(
    {
      store: () => store,
      open: () => null,
      changed: async () => undefined,
      replaced: async () => undefined,
      swap: async () => false,
      removed: () => undefined,
      lost: (_id, lease) => void lost.push(lease),
      note: (_kind, text) => void notes.push(text),
      // A clash takes the service's copy, so this one is the restore point.
      pick: async () => 'there',
    },
    () => ui.en,
    undefined,
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
      removeItem: (key) => void values.delete(key),
    },
    base,
  );
  return { store, sync, lost, notes };
}

const hpOf = async (store: CharacterStore) => (await store.get(ID))?.data.fields['HP Current'];

describe.skipIf(!settings.DB_HOST || !settings.DB_NAME)('the app’s sync on the real service', () => {
  beforeAll(() => {
    db = connect(settings) as Db;
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.change(`DROP TABLE IF EXISTS ${TABLES.join(', ')}`);
    const { handle } = service({ ...settings, ADMIN_PASSWORD: ADMIN, APP_URL: 'https://app.example/' }, db);
    server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('carries a character and its changes between two devices, and keeps the losing copy of a clash', async () => {
    const code = await addPlayer('Anna');
    const laptop = await device();
    const ipad = await device();
    await laptop.store.put(anna('20'));
    expect(await laptop.sync.connect(code, 'Laptop')).toBe('ok');
    expect(await ipad.sync.connect(code.replaceAll('-', ' ').toUpperCase(), 'iPad')).toBe('ok');
    expect(await hpOf(ipad.store)).toEqual({ value: '20' });

    // Both change it before either syncs: the iPad's goes out first and wins.
    await laptop.store.put(anna('5', (await laptop.store.get(ID))!));
    await ipad.store.put(anna('15', (await ipad.store.get(ID))!));
    await ipad.sync.round(false);
    await laptop.sync.round(false);
    await laptop.sync.round(false);
    expect(await hpOf(laptop.store)).toEqual({ value: '15' });
    expect((await laptop.store.points(ID)).map((p) => p.reason)).toEqual(['sync']);
    expect(laptop.sync.state).toBe('synced');
  });

  it('says who has a character open, and lets the other device take it over', async () => {
    const code = await addPlayer('Anna');
    const laptop = await device();
    const ipad = await device();
    await laptop.store.put(anna('20'));
    await laptop.sync.connect(code, 'Laptop');
    await ipad.sync.connect(code, 'iPad');
    expect(await laptop.sync.hold(ID)).toEqual({ held: true });
    expect(await ipad.sync.hold(ID)).toMatchObject({ held: false, lease: { device: 'Laptop' } });
    expect(await ipad.sync.hold(ID, true)).toEqual({ held: true });
    laptop.sync.release(ID);
    ipad.sync.release(ID);
  });

  it('brings a character back that another device changed before it heard of the delete', async () => {
    const code = await addPlayer('Anna');
    const laptop = await device();
    const ipad = await device();
    await laptop.store.put(anna('20'));
    await laptop.sync.connect(code, 'Laptop');
    await ipad.sync.connect(code, 'iPad');
    await laptop.store.delete(ID, (await laptop.store.syncRecords()).get(ID));
    await laptop.sync.round(false);
    await ipad.store.put(anna('7', (await ipad.store.get(ID))!));
    await ipad.sync.round(true);
    await laptop.sync.round(true);
    expect(await hpOf(laptop.store)).toEqual({ value: '7' });
    expect((await laptop.store.get(ID))?.meta.name).toBe('Anna');
    expect([laptop.sync.state, ipad.sync.state]).toEqual(['synced', 'synced']);
  });

  it('deletes on the other device, and forgets this one', async () => {
    const code = await addPlayer('Anna');
    const laptop = await device();
    const ipad = await device();
    await laptop.store.put(anna('20'));
    await laptop.sync.connect(code, 'Laptop');
    await ipad.sync.connect(code, 'iPad');
    await laptop.store.delete(ID, (await laptop.store.syncRecords()).get(ID));
    await laptop.sync.round(false);
    await ipad.sync.round(true);
    expect(await ipad.store.get(ID)).toBeUndefined();

    expect(await ipad.sync.forgetThisDevice()).toBe('ok');
    expect((await laptop.sync.listDevices())?.map((d) => d.name)).toEqual(['Laptop']);
  });

  it('shows a Lager change at once as the service then makes it, and on the other device', async () => {
    const code = await addPlayer('Anna');
    const lagerOf = async (name: string) => {
      let token: string | null = null;
      const api = new SyncApi(() => token, base);
      token = (await api.login(code, name)).token;
      const store = new LagerStore(api, () => 'Anna');
      await store.refresh();
      return store;
    };
    const laptop = await lagerOf('Laptop');
    const ipad = await lagerOf('iPad');
    expect(laptop.status).toBe('ready');
    // The times differ by the request's way there; everything else must match.
    const plain = (lager: Lager | null) => ({
      ...lager,
      version: 0,
      updated: 0,
      items: lager?.items.map((item) => ({ ...item, updated: 0 })),
    });
    const rounds: Op[][] = [
      [
        { op: 'addGroup', id: 'g1', name: 'Magic items', kind: 'place' },
        { op: 'addGroup', id: 'g2', name: 'Materials', kind: 'count' },
        {
          op: 'add',
          id: 'a',
          group: 'g1',
          name: 'Goggles of Night',
          count: 1,
          place: 'Lager',
          note: 'Darkvision.',
          rarity: 'uncommon',
        },
        { op: 'add', id: 'b', group: 'g2', name: 'Iron Ore', count: 2, place: '', note: '' },
        { op: 'add', id: 'x', group: 'nowhere', name: 'Lost', count: 1, place: '', note: '' },
        { op: 'gold', to: 123_450 },
        { op: 'goldNote', note: 'for the ship' },
      ],
      [
        { op: 'count', id: 'b', by: -5 },
        { op: 'set', id: 'a', place: 'Aria', note: 'Darkvision, 60 feet.' },
        { op: 'set', id: 'b', rarity: 'rare' },
        { op: 'set', id: 'a', group: 'g2' },
        { op: 'set', id: 'a', group: 'nowhere', name: 'Goggles' },
        { op: 'renameGroup', id: 'g2', name: 'Stuff' },
        { op: 'addGroup', id: 'g3', name: 'Potions', kind: 'count' },
        { op: 'orderGroups', ids: ['g2', 'g1'] },
        { op: 'gold', by: -450 },
      ],
      [
        { op: 'remove', id: 'b' },
        { op: 'removeGroup', id: 'g1' },
      ],
    ];
    // One round after the other, each checked as it comes back.
    await rounds.reduce(async (done, ops) => {
      await done;
      const sent = laptop.change(ops);
      const shown = plain(laptop.lager);
      expect(await sent).toBe(true);
      expect(plain(laptop.lager)).toEqual(shown);
    }, Promise.resolve());
    await ipad.refresh();
    expect(plain(ipad.lager)).toEqual(plain(laptop.lager));
    expect(ipad.lager).toMatchObject({ copper: 123_000, by: 'Anna', groups: [{ name: 'Stuff' }, { name: 'Potions' }] });
  });

  it('hands out an item the same way as the stand-in the app’s tests use', async () => {
    // The same steps on the real service and on test/fake-sync.ts, compared step by step.
    const steps = async (api: (who: string) => SyncApi, campaign: number) => {
      const seen: unknown[] = [];
      const keep = (offer: Offer) => {
        const { created: _created, updated: _updated, id: _id, campaign: _campaign, ...rest } = offer;
        seen.push(rest);
        return offer;
      };
      const { id } = keep(await api('Mara').offer({ campaign, name: 'Cloak of Protection', rarity: 'uncommon' }));
      keep(await api('Bram').answerOffer(id, true));
      keep(await api('Cora').answerOffer(id, true));
      keep(await api('Mara').decideOffer(id, { roll: true }));
      keep(await api('Mara').decideOffer(id, { winner: 'Cora' }));
      keep(await api('Cora').takeOffer(id, 'Ysolde', 'Cloak of Protection'));
      const refused = await api('Bram')
        .answerOffer(id, false)
        .catch((error: { status?: number }) => error.status);
      seen.push(refused);
      const one = keep(await api('Mara').offer({ campaign, name: 'Wand of Web', to: 'Bram' }));
      seen.push((await api('Bram').news()).offers.map((offer) => offer.name));
      seen.push(one.state);
      // The same request twice (its answer got lost) is one hand-out.
      const rope = { campaign, name: 'Rope of Climbing', request: 'row-1' };
      const twice = [await api('Mara').offer(rope), await api('Mara').offer(rope)];
      seen.push(twice[0]?.id === twice[1]?.id, (await api('Mara').news()).offers.length);
      // "Your turn": each player hears only their own news; a stranger's name is refused.
      await api('Mara').sendTurn(campaign, {
        round: 2,
        now: 'Bram',
        nowName: 'Wren',
        next: 'Cora',
        nextName: 'Ysolde',
      });
      const news = async (who: string) => (await api(who).news()).turns.map(({ updated: _updated, ...rest }) => rest);
      seen.push(await news('Bram'), await news('Cora'), await news('Mara'));
      seen.push(
        await api('Mara')
          .sendTurn(campaign, { round: 2, now: 'Eskil', nowName: 'Pip', next: null, nextName: '' })
          .catch((error: { status?: number }) => error.status),
        await api('Bram')
          .endTurns(campaign)
          .catch((error: { status?: number }) => error.status),
      );
      await api('Mara').endTurns(campaign);
      seen.push(await news('Bram'));
      // The Lager's version comes with the news when it is asked for; for a campaign that isn't theirs it is null.
      const lagers = [undefined, null, campaign, campaign + 1];
      seen.push(await Promise.all(lagers.map(async (lager) => (await api('Bram').news(lager)).lager)));
      seen.push(
        await api('Bram')
          .news(-1)
          .catch((error: { status?: number }) => error.status),
      );
      return seen;
    };
    // The real service: Mara leads campaign 1, Bram and Cora play in it.
    const codes = { Mara: await addPlayer('Mara'), Bram: await addPlayer('Bram'), Cora: await addPlayer('Cora') };
    const ids = await db.rows<{ id: number; name: string }>('SELECT id, name FROM players');
    const idOf = (name: string) => String(ids.find((row) => row.name === name)?.id);
    const form = new URLSearchParams({ password: ADMIN, saveCampaign: '1', 'name-1': 'Ashfall', 'gm-1': idOf('Mara') });
    form.append('players-1', idOf('Bram'));
    form.append('players-1', idOf('Cora'));
    await fetch(`${base}/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept-Language': 'en' },
      body: form.toString(),
    });
    const signIn = async (address: string, code: string) => {
      let token: string | null = null;
      const api = new SyncApi(() => token, address);
      token = (await api.login(code, 'Laptop')).token;
      return api;
    };
    const real = {
      Mara: await signIn(base, codes.Mara),
      Bram: await signIn(base, codes.Bram),
      Cora: await signIn(base, codes.Cora),
    } as Record<string, SyncApi>;
    const fake = new FakeSync();
    fake.addPlayer('Mara', 'm');
    fake.addPlayer('Bram', 'b');
    fake.addPlayer('Cora', 'c');
    fake.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
    const stand = async (code: string) => {
      let token: string | null = null;
      const api = new SyncApi(() => token, 'https://sync.test', fake.fetcher);
      token = (await api.login(code, 'Laptop')).token;
      return api;
    };
    const stood = { Mara: await stand('m'), Bram: await stand('b'), Cora: await stand('c') } as Record<string, SyncApi>;
    const onReal = await steps((who) => real[who] as SyncApi, 1);
    const onFake = await steps((who) => stood[who] as SyncApi, 1);
    expect(onFake).toEqual(onReal);
    const lagerOf = (lager: unknown) =>
      (lager as Lager).items.map(({ name, place, rarity, count }) => ({ name, place, rarity, count }));
    expect(lagerOf(fake.lagerOf(1))).toEqual(lagerOf(await (real.Mara as SyncApi).lager(null, 1)));
    expect(lagerOf(fake.lagerOf(1))).toEqual([
      { name: 'Cloak of Protection', place: 'Ysolde', rarity: 'uncommon', count: 1 },
    ]);
  });
});
