// The group's Lager. The checks of what a request may say run everywhere; the Lager itself runs against a
// real MySQL or MariaDB when TEST_DB_HOST, TEST_DB_USER and TEST_DB_PASSWORD reach a server and TEST_LAGER_DB_NAME
// names an empty database it may wipe (server/README.md, "Tests"), and is skipped otherwise. Its own database,
// because test files run side by side and sync.test.ts wipes the same tables.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { service } from './app.ts';
import { connect, migrate, type Db } from './db.ts';
import { NOTES_FULL } from '../src/lager/protocol.ts';
import { LIMITS, parseOp, parseOps, sinceOf } from './lager.ts';

const OK = 200;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const G1 = 'g-magic';
const G2 = 'g-materials';
const I1 = 'i-rope';
const I2 = 'i-ore';
/** 1,234.5 gp in copper. */
const GOLD = 123_450;
const STEP = 1000;
const START = Date.parse('2026-11-15T12:00:00Z');

describe('what a Lager request may say', () => {
  it('reads each kind of op, with defaults for what an add leaves out', () => {
    expect(parseOp({ op: 'addGroup', id: G1, name: ' Magic items ', kind: 'place' }, 0)).toEqual({
      op: 'addGroup',
      id: G1,
      name: 'Magic items',
      kind: 'place',
    });
    expect(parseOp({ op: 'add', id: I1, group: G1, name: 'Rope of Climbing' }, 0)).toEqual({
      op: 'add',
      id: I1,
      group: G1,
      name: 'Rope of Climbing',
      count: 1,
      place: '',
      note: '',
      rarity: '',
    });
    expect(parseOp({ op: 'add', id: I1, group: G1, name: 'Rope of Climbing', rarity: 'uncommon' }, 0)).toMatchObject({
      rarity: 'uncommon',
    });
    expect(parseOp({ op: 'set', id: I1, rarity: 'very rare' }, 0)).toEqual({ op: 'set', id: I1, rarity: 'very rare' });
    // '' takes a rarity away again.
    expect(parseOp({ op: 'set', id: I1, rarity: '' }, 0)).toEqual({ op: 'set', id: I1, rarity: '' });
    expect(parseOp({ op: 'count', id: I2, by: -2 }, 0)).toEqual({ op: 'count', id: I2, by: -2 });
    expect(parseOp({ op: 'set', id: I1, place: 'Aria' }, 0)).toEqual({ op: 'set', id: I1, place: 'Aria' });
    expect(parseOp({ op: 'gold', to: GOLD }, 0)).toEqual({ op: 'gold', to: GOLD });
    expect(parseOp({ op: 'gold', by: -100 }, 0)).toEqual({ op: 'gold', by: -100 });
  });

  it('refuses a bad op and says which one and what is wrong', () => {
    const refused = (value: unknown) => {
      try {
        parseOps({ ops: [{ op: 'remove', id: I1 }, value] });
      } catch (error) {
        return { status: (error as { status: number }).status, details: (error as { details: unknown }).details };
      }
      return null;
    };
    expect(refused({ op: 'explode', id: I1 })).toEqual({ status: BAD_REQUEST, details: { index: 1, what: 'op' } });
    expect(refused({ op: 'add', id: I1, group: G1, name: '   ' })).toMatchObject({ details: { what: 'name' } });
    expect(refused({ op: 'add', id: 'a b', group: G1, name: 'x' })).toMatchObject({ details: { what: 'id' } });
    expect(refused({ op: 'count', id: I1, by: 1.5 })).toMatchObject({ details: { what: 'by' } });
    expect(refused({ op: 'gold', by: 1, to: 2 })).toMatchObject({ details: { what: 'gold' } });
    expect(refused({ op: 'gold', to: -1 })).toMatchObject({ details: { what: 'to' } });
    expect(refused({ op: 'addGroup', id: G1, name: 'x', kind: 'list' })).toMatchObject({ details: { what: 'kind' } });
    expect(refused({ op: 'add', id: I1, group: G1, name: 'x', note: 'y'.repeat(LIMITS.note + 1) })).toMatchObject({
      details: { what: 'note' },
    });
    expect(refused({ op: 'set', id: I1, rarity: 'mythic' })).toMatchObject({ details: { what: 'rarity' } });
    expect(refused({ op: 'set', id: I1, rarity: 'Rare' })).toMatchObject({ details: { what: 'rarity' } });
    expect(refused({ op: 'add', id: I1, group: G1, name: 'x', rarity: 3 })).toMatchObject({
      details: { what: 'rarity' },
    });
    expect(refused({ op: 'orderGroups', ids: [] })).toMatchObject({ details: { what: 'ids' } });
    expect(refused({ op: 'orderGroups', ids: [G1, G1] })).toMatchObject({ details: { what: 'ids' } });
    expect(refused({ op: 'orderGroups', ids: [G1, 'a b'] })).toMatchObject({ details: { what: 'id' } });
    expect(refused({ op: 'orderGroups', ids: G1 })).toMatchObject({ details: { what: 'ids' } });
    const tooMany = Array.from({ length: LIMITS.groups + 1 }, (_, index) => `g-${index}`);
    expect(refused({ op: 'orderGroups', ids: tooMany })).toMatchObject({ details: { what: 'ids' } });
    // An op named after an object's own properties is no op.
    expect(refused({ op: 'toString', id: I1 })).toMatchObject({ details: { what: 'op' } });
  });

  it('wants at least one op and not too many', () => {
    expect(() => parseOps({ ops: [] })).toThrow('bad body');
    expect(() => parseOps({})).toThrow('bad body');
    expect(() => parseOps({ ops: Array.from({ length: LIMITS.ops + 1 }, () => ({ op: 'remove', id: I1 })) })).toThrow(
      'bad body',
    );
  });

  it('reads ?since= only when it is a plain version number', () => {
    expect(sinceOf('/lager?since=12')).toBe(12);
    expect(sinceOf('/api/lager?since=0')).toBe(0);
    expect(sinceOf('/lager')).toBeNull();
    expect(sinceOf('/lager?since=-1')).toBeNull();
    expect(sinceOf('/lager?since=1e3')).toBeNull();
    expect(sinceOf('/lager?since=')).toBeNull();
  });
});

const env = process.env;
const settings = {
  DB_HOST: env.TEST_DB_HOST,
  DB_NAME: env.TEST_LAGER_DB_NAME,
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

let db: Db;
let server: Server;
let base: string;
let now = START;

async function call(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> };
}

/** A made-up player with a device signed in; returns the device's token. */
/** The admin page's answer to a form. */
async function admin(fields: Record<string, string>): Promise<string> {
  const res = await fetch(`${base}/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept-Language': 'en' },
    body: new URLSearchParams({ password: ADMIN, ...fields }).toString(),
  });
  return res.text();
}

/** A new player in the first group's first campaign (where the Lager from before campaigns is), signed in. */
async function player(name: string, campaigns: string[] = ['1']): Promise<string> {
  const form = new URLSearchParams({ password: ADMIN, addPlayer: '1', 'playerName-1': name });
  campaigns.forEach((c) => form.append('join-1', c));
  const res = await fetch(`${base}/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept-Language': 'en' },
    body: form.toString(),
  });
  const page = await res.text();
  const at = page.indexOf('#/join/') + '#/join/'.length;
  const invite = page.slice(at, page.indexOf('<', at));
  const { body } = await call('POST', '/join', { invite, device: 'Laptop' });
  return body.token as string;
}

const change = (token: string, ...ops: unknown[]) => call('POST', '/lager', { ops }, token);

interface Item {
  id: string;
  group: string;
  name: string;
  count: number;
  place: string;
  note: string;
  rarity: string;
  by: string;
}

const items = (body: Record<string, unknown>) => body.items as Item[];
const item = (body: Record<string, unknown>, id: string) => items(body).find((entry) => entry.id === id);

describe.skipIf(!settings.DB_HOST || !settings.DB_NAME)('the Lager on a real database', () => {
  beforeAll(() => {
    db = connect(settings) as Db;
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    now = START;
    await db.change(`DROP TABLE IF EXISTS ${TABLES.join(', ')}`);
    const { handle } = service({ ...settings, ADMIN_PASSWORD: ADMIN, APP_URL: 'https://app.example/' }, db, () => now);
    server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    // Not "localhost": that is ::1 on some machines, and an IPv6 caller leaves a count for its wide network too.
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('starts empty and needs a signed-in device', async () => {
    expect((await call('GET', '/lager')).status).toBe(UNAUTHORIZED);
    const token = await player('Aria');
    const { status, body } = await call('GET', '/lager', undefined, token);
    expect(status).toBe(OK);
    expect(body).toEqual({ version: 0, copper: 0, goldNote: '', updated: 0, by: '', groups: [], items: [] });
  });

  it('is the same Lager for every player, and says who changed what', async () => {
    const aria = await player('Aria');
    const bram = await player('Bram');
    now += STEP;
    const { body } = await change(
      aria,
      { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' },
      { op: 'add', id: I1, group: G1, name: 'Rope of Climbing', place: 'Lager', note: 'from the crypt' },
      { op: 'gold', to: GOLD },
      { op: 'goldNote', note: 'some of it is Bram’s' },
    );
    expect(body).toMatchObject({
      version: 1,
      copper: GOLD,
      by: 'Aria',
      updated: now,
      groups: [{ id: G1, kind: 'place' }],
    });
    now += STEP;
    const seen = await change(bram, { op: 'set', id: I1, place: 'Bram' });
    expect(item(seen.body, I1)).toMatchObject({ place: 'Bram', note: 'from the crypt', by: 'Bram' });
    expect((await call('GET', '/lager', undefined, aria)).body).toEqual(seen.body);
  });

  it('answers a device that is up to date with the version only', async () => {
    const token = await player('Aria');
    const { body } = await change(token, { op: 'gold', by: 100 });
    expect((await call('GET', `/lager?since=${body.version as number}`, undefined, token)).body).toEqual({
      version: 1,
    });
    expect((await call('GET', '/lager?since=0', undefined, token)).body.copper).toBe(100);
  });

  it('counts two players’ changes at the same moment both, and never below 0', async () => {
    const aria = await player('Aria');
    const bram = await player('Bram');
    await change(
      aria,
      { op: 'addGroup', id: G2, name: 'Materials', kind: 'count' },
      { op: 'add', id: I2, group: G2, name: 'Iron Ore', count: 17 },
    );
    await Promise.all([change(aria, { op: 'count', id: I2, by: 1 }), change(bram, { op: 'count', id: I2, by: 1 })]);
    const { body } = await call('GET', '/lager', undefined, aria);
    expect(item(body, I2)?.count).toBe(19);
    expect(item((await change(bram, { op: 'count', id: I2, by: -50 })).body, I2)?.count).toBe(0);
    await Promise.all([change(aria, { op: 'gold', by: 250 }), change(bram, { op: 'gold', by: 250 })]);
    expect((await call('GET', '/lager', undefined, aria)).body.copper).toBe(500);
    expect((await change(aria, { op: 'gold', by: -1000 })).body.copper).toBe(0);
  });

  it('does nothing twice: a repeated add, and changes to what someone removed meanwhile', async () => {
    const token = await player('Aria');
    const add = { op: 'add', id: I1, group: G1, name: 'Rope of Climbing' };
    await change(token, { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' }, add);
    expect(items((await change(token, add)).body)).toHaveLength(1);
    await change(token, { op: 'remove', id: I1 });
    const { status, body } = await change(token, { op: 'count', id: I1, by: 1 }, { op: 'set', id: I1, name: 'Rope' });
    expect(status).toBe(OK);
    expect(items(body)).toEqual([]);
    // Into a group that is gone: nothing is added.
    await change(token, { op: 'removeGroup', id: G1 });
    expect(items((await change(token, add)).body)).toEqual([]);
  });

  it('moves an item to another group, and removes a group with its items', async () => {
    const token = await player('Aria');
    await change(
      token,
      { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' },
      { op: 'addGroup', id: G2, name: 'Materials', kind: 'count' },
      { op: 'add', id: I1, group: G1, name: 'Rope of Climbing' },
      { op: 'add', id: I2, group: G1, name: 'Iron Ore' },
    );
    expect(item((await change(token, { op: 'set', id: I2, group: G2 })).body, I2)?.group).toBe(G2);
    // A group that doesn't exist leaves the item where it is.
    expect(item((await change(token, { op: 'set', id: I2, group: 'g-none' })).body, I2)?.group).toBe(G2);
    const { body } = await change(token, { op: 'renameGroup', id: G2, name: 'Ore' }, { op: 'removeGroup', id: G1 });
    expect(body.groups).toEqual([{ id: G2, name: 'Ore', kind: 'count' }]);
    expect(items(body).map((entry) => entry.id)).toEqual([I2]);
  });

  it('puts the groups in the order a player picked, with one added meanwhile after them', async () => {
    const token = await player('Aria');
    const G3 = 'g-potions';
    await change(
      token,
      { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' },
      { op: 'addGroup', id: G2, name: 'Materials', kind: 'count' },
      { op: 'addGroup', id: G3, name: 'Potions', kind: 'count' },
    );
    const ids = (body: Record<string, unknown>) => (body.groups as { id: string }[]).map((group) => group.id);
    expect(ids((await change(token, { op: 'orderGroups', ids: [G2, G1, G3] })).body)).toEqual([G2, G1, G3]);
    // A device that didn't know G3 yet names only the two it showed: G3 keeps its place after them.
    expect(ids((await change(token, { op: 'orderGroups', ids: [G1, G2] })).body)).toEqual([G1, G2, G3]);
    expect(ids((await change(token, { op: 'orderGroups', ids: [G3, 'g-gone'] })).body)).toEqual([G3, G1, G2]);
    // A group added after a new order still comes last.
    expect(ids((await change(token, { op: 'addGroup', id: 'g-gems', name: 'Gems', kind: 'count' })).body)).toEqual([
      G3,
      G1,
      G2,
      'g-gems',
    ]);
  });

  it('keeps the items in the order they were added, and an import of a whole list in one request', async () => {
    const token = await player('Aria');
    const names = Array.from({ length: 120 }, (_, index) => `Item ${index}`);
    const { status, body } = await change(
      token,
      { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' },
      ...names.map((name, index) => ({ op: 'add', id: `i-${index}`, group: G1, name })),
    );
    expect(status).toBe(OK);
    expect(items(body).map((entry) => entry.name)).toEqual(names);
  });

  it('keeps the Lager when the player who changed it is removed', async () => {
    const token = await player('Aria');
    await change(
      token,
      { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' },
      { op: 'add', id: I1, group: G1, name: 'Rope' },
    );
    await db.change("DELETE FROM players WHERE name = 'Aria'");
    const other = await player('Bram');
    const { body } = await call('GET', '/lager', undefined, other);
    expect(item(body, I1)).toMatchObject({ name: 'Rope', by: '' });
    expect(body.by).toBe('');
  });

  it('applies a request whole or not at all, also when an op fails while it is applied', async () => {
    const token = await player('Aria');
    // The limit on groups is only found while applying: the gold set before it must not stay behind.
    const groups = Array.from({ length: LIMITS.groups + 1 }, (_, index) => ({
      op: 'addGroup',
      id: `g-${index}`,
      name: `Group ${index}`,
      kind: 'count',
    }));
    const { status, body } = await change(token, { op: 'gold', to: GOLD }, ...groups);
    expect(status).toBe(BAD_REQUEST);
    expect(body.error).toBe('too many groups');
    expect((await call('GET', '/lager', undefined, token)).body).toMatchObject({ version: 0, copper: 0, groups: [] });
  });

  /** Items with a note of the longest size, as many as `bytes` needs, straight into the table; their ids. */
  async function fillNotes(bytes: number): Promise<string[]> {
    const note = 'x'.repeat(LIMITS.note);
    const ids = Array.from({ length: Math.ceil(bytes / LIMITS.note) }, (_, index) => `long-${index}`);
    await db.change(
      `INSERT INTO lager_items (id, campaign_id, group_id, name, count, place, note, position, updated)
       VALUES ${ids.map(() => '(?, 1, ?, ?, 1, ?, ?, 1, 0)').join(', ')}`,
      ids.flatMap((id) => [id, G1, id, 'Lager', note]),
    );
    return ids;
  }

  it('keeps all notes of a Lager together under their limit, counted in bytes', async () => {
    const token = await player('Aria');
    await change(token, { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' });
    await fillNotes(LIMITS.notes - LIMITS.note);
    // Room for one more of the longest size, but not for as many letters of two bytes each.
    const add = (note: string) => ({ op: 'add', id: I1, group: G1, name: 'Rope of Climbing', note });
    const refused = await change(token, { op: 'gold', to: GOLD }, add('é'.repeat(LIMITS.note)));
    expect(refused).toMatchObject({ status: BAD_REQUEST, body: { error: NOTES_FULL, max: LIMITS.notes } });
    expect((await call('GET', '/lager', undefined, token)).body).toMatchObject({ version: 1, copper: 0 });
    expect((await change(token, add('x'.repeat(LIMITS.note)))).status).toBe(OK);
    // Full: an item without a note still goes in, a longer note doesn't.
    expect((await change(token, { op: 'add', id: I2, group: G1, name: 'Ore' })).status).toBe(OK);
    expect((await change(token, { op: 'set', id: I2, note: 'red' })).body.error).toBe(NOTES_FULL);
    // Shorter in one place makes room in another, also within one request.
    const swapped = await change(token, { op: 'set', id: I2, note: 'red' }, { op: 'set', id: I1, note: 'knotted' });
    expect(item(swapped.body, I2)).toMatchObject({ note: 'red' });
  });

  it('opens a Lager with more in its notes than the limit, and lets it get smaller', async () => {
    const token = await player('Aria');
    await change(token, { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' });
    const ids = await fillNotes(LIMITS.notes * 2);
    const { status, body } = await call('GET', '/lager', undefined, token);
    expect([status, items(body).length]).toEqual([OK, ids.length]);
    const [first, second] = ids;
    expect((await change(token, { op: 'set', id: first, place: 'Aria' }, { op: 'gold', by: 1 })).status).toBe(OK);
    expect((await change(token, { op: 'set', id: first, note: 'short' })).status).toBe(OK);
    expect((await change(token, { op: 'remove', id: second })).status).toBe(OK);
    expect((await change(token, { op: 'set', id: first, note: 'longer again' })).body.error).toBe(NOTES_FULL);
  });

  it('counts the notes of each campaign on their own', async () => {
    const token = await player('Aria');
    await change(token, { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' });
    await fillNotes(LIMITS.notes);
    await db.change("INSERT INTO campaigns (id, group_id, name, created) VALUES (2, 1, 'Second', 0)");
    await db.change('INSERT INTO campaign_players (campaign_id, player_id) SELECT 2, id FROM players');
    await db.change("INSERT INTO lager (id, version, copper, gold_note, updated) VALUES (2, 0, 0, '', 0)");
    const ops = [
      { op: 'addGroup', id: G2, name: 'Magic items', kind: 'place' },
      { op: 'add', id: I1, group: G2, name: 'Rope of Climbing', note: 'knotted' },
    ];
    expect((await call('POST', '/lager', { campaign: 2, ops }, token)).status).toBe(OK);
  });

  it('applies a request sent again (a retry after a lost answer) only once', async () => {
    const token = await player('Aria');
    await change(
      token,
      { op: 'addGroup', id: G2, name: 'Materials', kind: 'count' },
      { op: 'add', id: I2, group: G2, name: 'Iron Ore', count: 5 },
    );
    const plusOne = {
      request: 'r-1',
      ops: [
        { op: 'count', id: I2, by: 1 },
        { op: 'gold', by: 100 },
      ],
    };
    const first = await call('POST', '/lager', plusOne, token);
    const again = await call('POST', '/lager', plusOne, token);
    expect(again.status).toBe(OK);
    expect(again.body).toEqual(first.body);
    expect(item(again.body, I2)?.count).toBe(6);
    expect(again.body.copper).toBe(100);
    // Another request with the same ops counts again.
    const next = await call('POST', '/lager', { ...plusOne, request: 'r-2' }, token);
    expect(item(next.body, I2)?.count).toBe(7);
    expect((await call('POST', '/lager', { ...plusOne, request: 'not an id' }, token)).status).toBe(BAD_REQUEST);
  });

  it('takes many players’ requests at once, in any order of items, without losing one', async () => {
    const tokens = await Promise.all(['Aria', 'Bram', 'Cora'].map((name) => player(name)));
    const [aria] = tokens as [string];
    await change(
      aria,
      { op: 'addGroup', id: G2, name: 'Materials', kind: 'count' },
      { op: 'add', id: I1, group: G2, name: 'Rope', count: 0 },
      { op: 'add', id: I2, group: G2, name: 'Iron Ore', count: 0 },
    );
    const ROUNDS = 8;
    const answers = await Promise.all(
      Array.from({ length: ROUNDS }, (_, round) =>
        tokens.map((token, index) =>
          (round + index) % 2
            ? change(token, { op: 'count', id: I1, by: 1 }, { op: 'count', id: I2, by: 1 }, { op: 'gold', by: 1 })
            : change(token, { op: 'gold', by: 1 }, { op: 'count', id: I2, by: 1 }, { op: 'count', id: I1, by: 1 }),
        ),
      ).flat(),
    );
    expect(answers.map((answer) => answer.status)).toEqual(answers.map(() => OK));
    const { body } = await call('GET', '/lager', undefined, aria);
    const total = ROUNDS * tokens.length;
    expect([item(body, I1)?.count, item(body, I2)?.count, body.copper]).toEqual([total, total, total]);
    expect(body.version).toBe(total + 1);
  });

  it('runs a transaction again that MySQL ended as a deadlock, and rolls back one that failed', async () => {
    const token = await player('Aria');
    await change(
      token,
      { op: 'addGroup', id: G1, name: 'A', kind: 'place' },
      { op: 'addGroup', id: G2, name: 'B', kind: 'place' },
    );
    // Two transactions lock the two groups in opposite order, each waiting until the other holds its first lock:
    // MySQL ends one of them as a deadlock, and it runs again after the other commits.
    let runs = 0;
    let holding = 0;
    let release = () => {};
    const bothHold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const lockBoth = (first: string, second: string, name: string) =>
      db.transaction(async (tx) => {
        runs += 1;
        // The run again after the deadlock goes straight through. `runs` is read before the first await: read after
        // it, it may already count the other transaction.
        const again = runs > 2;
        await tx.change('UPDATE lager_groups SET name = ? WHERE id = ?', [name, first]);
        if (!again) {
          // Both wait until both hold their first lock (a barrier). Letting go as soon as the second one held its
          // lock was flaky: it could take both locks before the first one's UPDATE reached MySQL.
          holding += 1;
          if (holding === 2) release();
          await bothHold;
        }
        await tx.change('UPDATE lager_groups SET name = ? WHERE id = ?', [name, second]);
      });
    await Promise.all([lockBoth(G1, G2, 'one'), lockBoth(G2, G1, 'two')]);
    expect(runs).toBe(3);
    const names = await db.rows<{ name: string }>('SELECT name FROM lager_groups ORDER BY id');
    expect(new Set(names.map((row) => row.name)).size).toBe(1);
    await expect(
      db.transaction(async (tx) => {
        await tx.change("UPDATE lager_groups SET name = 'gone' WHERE id = ?", [G1]);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await db.rows('SELECT id FROM lager_groups WHERE name = ?', ['gone'])).toEqual([]);
  });

  it('adds the Lager to a database the live service made before it, and keeps its players', async () => {
    const token = await player('Aria');
    // A live database from before the Lager: schema version 1, no Lager tables.
    await db.change('DROP TABLE lager_requests, lager_items, lager_groups, lager');
    await db.change('UPDATE schema_version SET version = 1');
    expect(await migrate(db)).toBe(7);
    expect(await db.rows('SELECT name FROM players')).toEqual([{ name: 'Aria' }]);
    expect((await call('GET', '/lager', undefined, token)).body).toMatchObject({ version: 0, copper: 0, items: [] });
    // Run again (a second process starting): nothing changes.
    await change(token, { op: 'gold', to: GOLD });
    await db.change('UPDATE schema_version SET version = 1');
    await migrate(db);
    expect((await call('GET', '/lager', undefined, token)).body).toMatchObject({ version: 1, copper: GOLD });
  });

  it('gives the items of a Lager from before rarities none, and keeps a rarity once set', async () => {
    const token = await player('Aria');
    await change(
      token,
      { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' },
      { op: 'add', id: I1, group: G1, name: 'Rope of Climbing', place: 'Lager' },
    );
    // The live database before this step: schema version 2, no rarity column.
    await db.change('ALTER TABLE lager_items DROP COLUMN rarity');
    await db.change('UPDATE schema_version SET version = 2');
    expect(await migrate(db)).toBe(7);
    expect(item((await call('GET', '/lager', undefined, token)).body, I1)).toMatchObject({ rarity: '' });
    now += STEP;
    const { body } = await change(
      token,
      { op: 'set', id: I1, rarity: 'uncommon' },
      { op: 'add', id: I2, group: G1, name: 'Wand of Web', place: 'Lager', rarity: 'rare' },
    );
    expect(items(body).map(({ id, rarity }) => [id, rarity])).toEqual([
      [I1, 'uncommon'],
      [I2, 'rare'],
    ]);
    // A set that doesn't name the rarity leaves it; '' takes it away.
    const kept = await change(token, { op: 'set', id: I1, note: 'knotted' });
    expect(item(kept.body, I1)).toMatchObject({ rarity: 'uncommon', note: 'knotted' });
    const none = await change(token, { op: 'set', id: I1, rarity: '' });
    expect(item(none.body, I1)).toMatchObject({ rarity: '' });
    // Run the step again (a second process starting): the column is there, nothing fails.
    await db.change('UPDATE schema_version SET version = 2');
    expect(await migrate(db)).toBe(7);
  });

  it('refuses a request with one bad op without applying any of it', async () => {
    const token = await player('Aria');
    const { status } = await change(token, { op: 'gold', to: GOLD }, { op: 'count', id: I1 });
    expect(status).toBe(BAD_REQUEST);
    expect((await call('GET', '/lager', undefined, token)).body.copper).toBe(0);
  });

  it('keeps each campaign’s Lager apart, and lets a player reach only their own campaigns', async () => {
    const page = await admin({ addCampaign: '1', 'campaignName-1': 'Salt Road' });
    expect(page).toContain('Salt Road');
    const [salt] = await db.rows<{ id: number }>("SELECT id FROM campaigns WHERE name = 'Salt Road'");
    const road = String(salt?.id);
    const aria = await player('Aria', ['1', road]);
    const bren = await player('Bren');
    // An app from before campaigns names none and gets the oldest campaign, the one with the old Lager.
    await change(aria, { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' });
    const road1 = await call('POST', '/lager', { campaign: salt?.id, ops: [{ op: 'gold', to: GOLD }] }, aria);
    expect(road1.status).toBe(OK);
    expect(road1.body).toMatchObject({ copper: GOLD, groups: [] });
    expect((await call('GET', '/lager?campaign=1', undefined, bren)).body).toMatchObject({ copper: 0 });
    expect((await call('GET', '/lager', undefined, bren)).body.groups).toHaveLength(1);
    // Bren doesn't play in the Salt Road: neither reading nor changing its Lager.
    expect((await call('GET', `/lager?campaign=${road}`, undefined, bren)).status).toBe(FORBIDDEN);
    const refused = await call('POST', '/lager', { campaign: salt?.id, ops: [{ op: 'gold', to: 1 }] }, bren);
    expect(refused.status).toBe(FORBIDDEN);
    // An id from the first Lager does nothing in the second one.
    await call('POST', '/lager', { campaign: salt?.id, ops: [{ op: 'renameGroup', id: G1, name: 'Stolen' }] }, aria);
    await call('POST', '/lager', { campaign: salt?.id, ops: [{ op: 'add', id: I1, group: G1, name: 'Rope' }] }, aria);
    const first = (await call('GET', '/lager?campaign=1', undefined, aria)).body;
    expect(first).toMatchObject({ groups: [{ id: G1, name: 'Magic items' }], items: [] });
    expect((await call('GET', '/lager?campaign=x', undefined, aria)).status).toBe(BAD_REQUEST);
    // What the app asks to know where it plays.
    const listed = await call('GET', '/campaigns', undefined, aria);
    expect(listed.body.campaigns).toMatchObject([
      { id: 1, name: 'Campaign', gm: '', leads: false, players: ['Aria', 'Bren'] },
      { id: salt?.id, name: 'Salt Road', players: ['Aria'] },
    ]);
  });

  it('deletes a campaign’s Lager with it, and only on the second press', async () => {
    await admin({ addCampaign: '1', 'campaignName-1': 'Short' });
    const [short] = await db.rows<{ id: number }>("SELECT id FROM campaigns WHERE name = 'Short'");
    const id = String(short?.id);
    const aria = await player('Aria', [id]);
    await call(
      'POST',
      '/lager',
      { campaign: short?.id, ops: [{ op: 'addGroup', id: G2, name: 'Ore', kind: 'count' }] },
      aria,
    );
    expect(await admin({ removeCampaign: id })).toContain('Remove Short?');
    expect(await db.rows('SELECT id FROM lager_groups WHERE id = ?', [G2])).toHaveLength(1);
    expect(await admin({ removeCampaignConfirmed: id })).toContain('Short was removed.');
    expect(await db.rows('SELECT id FROM lager_groups WHERE id = ?', [G2])).toEqual([]);
    expect(await db.rows('SELECT id FROM lager WHERE id = ?', [id])).toEqual([]);
    expect((await call('GET', `/lager?campaign=${id}`, undefined, aria)).status).toBe(FORBIDDEN);
  });

  it('seats players of other groups too, but nobody who doesn’t exist', async () => {
    await admin({ action: 'addGroup', groupName: 'Other table' });
    await player('Aria');
    const [aria] = await db.rows<{ id: number }>("SELECT id FROM players WHERE name = 'Aria'");
    const outsider = await db.change(
      "INSERT INTO players (name, code_hash, group_id, created) VALUES ('Zed', 'x', 2, 0)",
    );
    const form = new URLSearchParams({
      password: ADMIN,
      savePlayers: '1',
      'name-1': 'Ashfall',
      'gm-1': String(aria?.id),
    });
    form.append('players-1', String(outsider.insertId));
    form.append('players-1', String(aria?.id));
    form.append('players-1', '9999');
    await fetch(`${base}/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept-Language': 'en' },
      body: form.toString(),
    });
    expect(await db.rows('SELECT name, gm_player_id FROM campaigns WHERE id = 1')).toEqual([
      { name: 'Ashfall', gm_player_id: aria?.id },
    ]);
    expect(await db.rows('SELECT player_id FROM campaign_players WHERE campaign_id = 1 ORDER BY player_id')).toEqual([
      { player_id: aria?.id },
      { player_id: outsider.insertId },
    ]);
  });

  it('keeps the old game master in the campaign when another one takes over', async () => {
    await player('Aria');
    await player('Bren');
    const ids = await db.rows<{ id: number; name: string }>('SELECT id, name FROM players ORDER BY name');
    const [aria, bren] = ids.map((row) => String(row.id));
    const save = (gm: string, seats: string[], button = 'savePlayers') => {
      const form = new URLSearchParams({ password: ADMIN, [button]: '1', 'name-1': 'Campaign', 'gm-1': gm });
      seats.forEach((seat) => form.append('players-1', seat));
      return fetch(`${base}/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept-Language': 'en' },
        body: form.toString(),
      });
    };
    const seated = async () =>
      (
        await db.rows<{ player_id: number }>(
          'SELECT player_id FROM campaign_players WHERE campaign_id = 1 ORDER BY player_id',
        )
      ).map((row) => String(row.player_id));
    // Aria leads and plays; the next save's form has no seat for her (the page draws none), and she stays in.
    await save(aria ?? '', [aria ?? '', bren ?? '']);
    await save(aria ?? '', [bren ?? '']);
    expect(await seated()).toEqual([aria, bren]);
    // Bren takes over: his seat isn't drawn either, Aria's place stays.
    await save(bren ?? '', [bren ?? '']);
    expect(await seated()).toEqual([aria, bren]);
    // Nobody leads any more: Bren gets his seat back.
    await save('', [aria ?? '']);
    expect(await seated()).toEqual([aria, bren]);
    // The table's own Save doesn't touch the seats, whatever a window closed without saving left ticked ...
    await save('', [aria ?? ''], 'saveCampaign');
    expect(await seated()).toEqual([aria, bren]);
    // ... but a game master replaced there keeps a place as well.
    await save(bren ?? '', [], 'savePlayers');
    await save(aria ?? '', [], 'savePlayers');
    expect(await seated()).toEqual([bren]);
    await save(bren ?? '', [], 'saveCampaign');
    expect(await seated()).toEqual([aria, bren]);
  });

  it('moves a database from before campaigns into one group and campaign, Lager and players included', async () => {
    const token = await player('Aria');
    await change(token, { op: 'addGroup', id: G1, name: 'Magic items', kind: 'place' }, { op: 'gold', to: GOLD });
    // The live database before campaigns: schema version 3.
    await db.change('DROP TABLE turns, offer_replies, offers, invites, campaign_players, campaigns, player_groups');
    await db.change('ALTER TABLE players DROP COLUMN group_id');
    await db.change('ALTER TABLE lager_groups DROP INDEX lager_groups_campaign, DROP COLUMN campaign_id');
    await db.change('ALTER TABLE lager_items DROP INDEX lager_items_campaign, DROP COLUMN campaign_id');
    await db.change('ALTER TABLE lager MODIFY id TINYINT UNSIGNED NOT NULL');
    await db.change('UPDATE schema_version SET version = 3');
    expect(await migrate(db)).toBe(7);
    // Run again from the start of the step (a second process, or a step that stopped halfway): nothing changes.
    await db.change('UPDATE schema_version SET version = 3');
    expect(await migrate(db)).toBe(7);
    expect((await call('GET', '/lager', undefined, token)).body).toMatchObject({ copper: GOLD, groups: [{ id: G1 }] });
    expect((await call('GET', '/campaigns', undefined, token)).body.campaigns).toMatchObject([
      { id: 1, group: 'Group', players: ['Aria'] },
    ]);
  });
});
