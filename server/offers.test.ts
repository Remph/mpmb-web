/* eslint-disable ts-patterns/no-magic-numbers -- rolls, counts and offer ids are the test data */
// Hand-outs and "Your turn" against a real MySQL or MariaDB, when TEST_DB_HOST, TEST_DB_USER and TEST_DB_PASSWORD
// reach a server and TEST_OFFERS_DB_NAME names an empty database it may wipe (server/README.md, "Tests"); skipped
// otherwise. Its own database, because test files run side by side and each wipes its tables.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LAGER_LIMITS } from '../src/lager/protocol.ts';
import { OFFER_KEEP_MS, OFFER_LIMITS, WON_COUNTS_MS, type Offer } from '../src/offers/protocol.ts';
import { TURN_KEEP_MS, type TurnNews } from '../src/turns/protocol.ts';
import { service } from './app.ts';
import { newInvite } from './campaigns.ts';
import { connect, type Db } from './db.ts';

const OK = 200;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const START = Date.parse('2026-12-21T19:00:00Z');

const env = process.env;
const settings = {
  DB_HOST: env.TEST_DB_HOST,
  DB_NAME: env.TEST_OFFERS_DB_NAME,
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
/** Runs after each of the service's transactions committed, before it goes on: a test can let another request in. */
let committed: () => Promise<void> = () => Promise.resolve();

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

async function adminForm(form: URLSearchParams): Promise<string> {
  form.set('password', ADMIN);
  const res = await fetch(`${base}/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept-Language': 'en' },
    body: form.toString(),
  });
  return res.text();
}

/** A new player in campaign 1, signed in on one device; returns the device's token. */
async function player(name: string): Promise<string> {
  const page = await adminForm(new URLSearchParams({ addPlayer: '1', 'playerName-1': name, 'join-1': '1' }));
  const at = page.indexOf('#/join/') + '#/join/'.length;
  const invite = page.slice(at, page.indexOf('<', at));
  const { body } = await call('POST', '/join', { invite, device: 'Laptop' });
  return body.token as string;
}

const idOf = async (name: string) =>
  (await db.rows<{ id: number }>('SELECT id FROM players WHERE name = ?', [name]))[0]?.id ?? 0;

/** Campaign 1 saved on the admin page with these players, led by Anna. */
async function seats(players: string[]): Promise<void> {
  const form = new URLSearchParams({ savePlayers: '1', 'name-1': 'Ashfall', 'gm-1': String(await idOf('Anna')) });
  await Promise.all(players.map(async (name) => form.append('players-1', String(await idOf(name)))));
  await adminForm(form);
}

/** Anna leads campaign 1; Bram, Cora and Dana play in it. */
async function table() {
  const anna = await player('Anna');
  const bram = await player('Bram');
  const cora = await player('Cora');
  const dana = await player('Dana');
  await seats(['Bram', 'Cora', 'Dana']);
  return { anna, bram, cora, dana };
}

const offer = (token: string, body: Record<string, unknown>) =>
  call('POST', '/offers', { campaign: 1, ...body }, token);
const answer = (token: string, id: number, want: boolean) => call('POST', `/offers/${id}/answer`, { want }, token);
const decide = (token: string, id: number, body: Record<string, unknown>) =>
  call('POST', `/offers/${id}/decide`, body, token);
const taken = (token: string, id: number, body: Record<string, unknown>) =>
  call('POST', `/offers/${id}/taken`, body, token);
const list = async (token: string) => (await call('GET', '/offers', undefined, token)).body.offers as Offer[];
const lagerItems = async (token: string) =>
  (await call('GET', '/lager?campaign=1', undefined, token)).body.items as { name: string; place: string }[];

describe.skipIf(!settings.DB_HOST || !settings.DB_NAME)('hand-outs on a real database', () => {
  beforeAll(() => {
    db = connect(settings) as Db;
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    now = START;
    committed = () => Promise.resolve();
    await db.change(`DROP TABLE IF EXISTS ${TABLES.join(', ')}`);
    const watched: Db = {
      ...db,
      transaction: async (work) => {
        const result = await db.transaction(work);
        await committed();
        return result;
      },
    };
    const { handle } = service(
      { ...settings, ADMIN_PASSWORD: ADMIN, APP_URL: 'https://app.example/' },
      watched,
      () => now,
    );
    server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('lets only the game master offer, and asks every player but them', async () => {
    const { anna, bram } = await table();
    expect((await offer(bram, { name: 'Wand of Web' })).status).toBe(FORBIDDEN);
    expect((await offer(anna, { name: '   ' })).status).toBe(BAD_REQUEST);
    expect((await offer(anna, { name: 'x'.repeat(OFFER_LIMITS.name + 1) })).status).toBe(BAD_REQUEST);
    expect((await offer(anna, { name: 'Wand', to: 'Zed' })).status).toBe(BAD_REQUEST);
    const made = await offer(anna, { name: ' Wand of Web ', rarity: 'uncommon', note: 'From the cellar' });
    expect(made.status).toBe(OK);
    expect(made.body).toMatchObject({
      name: 'Wand of Web',
      rarity: 'uncommon',
      by: 'Anna',
      to: null,
      state: 'open',
      replies: [
        { player: 'Bram', answer: null, roll: null, rolling: false },
        { player: 'Cora', answer: null },
        { player: 'Dana', answer: null },
      ],
    });
    // Both the game master and an asked player see it.
    expect(await list(anna)).toHaveLength(1);
    expect(await list(bram)).toHaveLength(1);
  });

  it('gives it to the one who wants it, and only they may say they took it', async () => {
    const { anna, bram, cora, dana } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await answer(bram, id, false);
    // An answer may change while others still think.
    await answer(bram, id, true);
    await answer(cora, id, false);
    const last = await answer(dana, id, false);
    expect(last.body).toMatchObject({ state: 'won', winner: 'Bram' });
    expect((await answer(cora, id, true)).status).toBe(CONFLICT);
    expect(await lagerItems(anna)).toEqual([]);
    expect((await taken(cora, id, { place: 'Wren' })).status).toBe(CONFLICT);
    expect((await taken(bram, id, { place: '  ' })).status).toBe(BAD_REQUEST);
    // Sent twice at once (a lost answer, tried again): one goes through, the Lager lists it once.
    const both = await Promise.all([
      taken(bram, id, { place: 'Wren', name: 'Wand of Web (charged)' }),
      taken(bram, id, { place: 'Wren', name: 'Wand of Web (charged)' }),
    ]);
    expect(both.map((res) => res.status).sort()).toEqual([OK, CONFLICT]);
    expect(both.find((res) => res.status === OK)?.body).toMatchObject({ state: 'taken', winner: 'Bram' });
    expect(await lagerItems(anna)).toEqual([expect.objectContaining({ name: 'Wand of Web (charged)', place: 'Wren' })]);
  });

  it('puts an offer nobody wants into the Lager once, even when the last two answer at the same time', async () => {
    const { anna, bram, cora, dana } = await table();
    const { id } = (await offer(anna, { name: 'Rope of Climbing', rarity: 'uncommon', note: 'Knotted' }))
      .body as unknown as Offer;
    await answer(bram, id, false);
    const both = await Promise.all([answer(cora, id, false), answer(dana, id, false)]);
    expect(both.map((res) => res.status)).toEqual([OK, OK]);
    expect((await list(anna))[0]).toMatchObject({ state: 'lager', winner: null });
    const items = await lagerItems(anna);
    expect(items).toEqual([
      expect.objectContaining({ name: 'Rope of Climbing', place: 'Lager', rarity: 'uncommon', note: 'Knotted' }),
    ]);
    // A second offer lands in the same magic item group.
    const second = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    expect((await decide(anna, second.id, { lager: true })).body).toMatchObject({ state: 'lager' });
    const groups = (await call('GET', '/lager?campaign=1', undefined, anna)).body.groups as unknown[];
    expect(groups).toHaveLength(1);
    expect(await lagerItems(anna)).toHaveLength(2);
  });

  it('ends an offer in a Lager without room for its note: the item goes in, its note doesn’t', async () => {
    const { anna, bram, cora, dana } = await table();
    const first = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await decide(anna, first.id, { lager: true });
    await db.change('UPDATE lager_items SET note = ?', ['x'.repeat(LAGER_LIMITS.notes)]);
    const { id } = (await offer(anna, { name: 'Rope of Climbing', note: 'Knotted' })).body as unknown as Offer;
    await answer(bram, id, false);
    await answer(cora, id, false);
    expect(await answer(dana, id, false)).toMatchObject({ status: OK, body: { state: 'lager' } });
    expect(await lagerItems(anna)).toContainEqual(expect.objectContaining({ name: 'Rope of Climbing', note: '' }));
  });

  it('lands in the Lager once when the game master sends it there just as the last answer comes in', async () => {
    const { anna, bram, cora, dana } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await answer(bram, id, true);
    await answer(cora, id, true);
    // Dana's answer is saved; before the service reads the offer again for her, the game master's call goes through.
    committed = async () => {
      committed = () => Promise.resolve();
      expect((await decide(anna, id, { lager: true })).status).toBe(OK);
    };
    expect((await answer(dana, id, false)).status).toBe(OK);
    expect(await lagerItems(anna)).toHaveLength(1);
  });

  it('makes one magic item group when two offers end in the Lager at the same time', async () => {
    const { anna } = await table();
    const ids = await Promise.all(
      ['Wand of Web', 'Rope of Climbing'].map(
        async (name) => ((await offer(anna, { name })).body as unknown as Offer).id,
      ),
    );
    await Promise.all(ids.map((id) => decide(anna, id, { lager: true })));
    const { groups, items } = (await call('GET', '/lager?campaign=1', undefined, anna)).body;
    expect(groups).toHaveLength(1);
    expect(items).toHaveLength(2);
  });

  it('puts an offer nobody wants into the Lager after its campaign lost its game master', async () => {
    const { anna, bram, cora, dana } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await db.change('UPDATE campaigns SET gm_player_id = NULL WHERE id = 1');
    await answer(bram, id, false);
    await answer(cora, id, false);
    expect((await answer(dana, id, false)).body).toMatchObject({ state: 'lager' });
    expect(await lagerItems(bram)).toHaveLength(1);
  });

  it('makes one offer of a request sent again after its answer got lost', async () => {
    const { anna, bram } = await table();
    const first = (await offer(anna, { name: 'Wand of Web', request: 'row-1' })).body;
    await answer(bram, first.id as number, true);
    const again = await offer(anna, { name: 'Wand of Web', request: 'row-1' });
    expect(again).toMatchObject({
      status: OK,
      body: { id: first.id, replies: [{ player: 'Bram', answer: 'want' }, {}, {}] },
    });
    // Both at once, too.
    const both = await Promise.all([1, 2].map(() => offer(anna, { name: 'Rope', request: 'row-2' })));
    expect(both.map((res) => res.status)).toEqual([OK, OK]);
    expect(await list(anna)).toHaveLength(2);
    expect((await offer(anna, { name: 'Rope', request: 'no spaces' })).status).toBe(BAD_REQUEST);
  });

  it('names a campaign’s characters and their players to its game master, and to nobody else', async () => {
    const { anna, bram, cora, dana } = await table();
    const put = (token: string, id: string, meta: object) =>
      call('PUT', `/characters/${id}`, { version: 0, meta, data: 'the sheet' }, token);
    await put(bram, 'b1', { name: ' Wren ', classes: 'Bard 3', portrait: 'data:secret' });
    await put(bram, 'b2', { name: 'Moss', campaign: 1 });
    await put(bram, 'b3', { name: 'Elsewhere', campaign: 'none' });
    await put(bram, 'b4', { name: 'Another table', campaign: 2 });
    await put(cora, 'c1', { name: '', campaign: 1 });
    await put(cora, 'c2', { name: 7 });
    await put(cora, 'c3', { name: 'Pip' });
    await put(dana, 'd1', { name: 'Gone' });
    await call('DELETE', '/characters/d1', { version: 1 }, dana);
    // The game master's own character stays out, also when they kept a seat from before they led the campaign.
    await db.change(
      "INSERT IGNORE INTO campaign_players (campaign_id, player_id) SELECT 1, id FROM players WHERE name = 'Anna'",
    );
    await put(anna, 'a1', { name: 'Not a player' });

    const [led] = (await call('GET', '/campaigns', undefined, anna)).body.campaigns as Record<string, unknown>[];
    expect(led).toMatchObject({ id: 1, leads: true });
    expect(led?.characters).toEqual([
      { name: 'Moss', player: 'Bram' },
      { name: 'Wren', player: 'Bram' },
      { name: 'Pip', player: 'Cora' },
    ]);
    const [played] = (await call('GET', '/campaigns', undefined, bram)).body.campaigns as Record<string, unknown>[];
    expect(played).toMatchObject({ id: 1, leads: false });
    expect(played).not.toHaveProperty('characters');

    // An invite link for the game master names the campaign, not who is in it: its holder isn't signed in yet.
    const [{ id: gm } = { id: 0 }] = await db.rows<{ id: number }>("SELECT id FROM players WHERE name = 'Anna'");
    const { token } = await newInvite(db, gm, now);
    const preview = await call('POST', '/invite', { invite: token });
    expect(preview).toMatchObject({ status: OK, body: { campaigns: [{ id: 1, leads: true }] } });
    expect(JSON.stringify(preview.body)).not.toContain('Wren');
  });

  it('reads the same names from a list entry with a picture, a very long name or odd values', async () => {
    const { anna, bram, cora } = await table();
    const long = 'Wren '.repeat(400);
    const metas: Record<string, object> = {
      a: { portrait: 'x'.repeat(100_000), name: 'Moss "the \\ Quiet" 🎲\nÄx', campaign: 1 },
      b: { name: long, campaign: 1 },
      c: { name: `${' '.repeat(600)}Pip` },
      d: { name: 'Half a pair \ud83c' },
      e: { name: { first: 'Not' }, campaign: 1 },
      f: { name: null },
      g: { nested: { name: 'Inside' } },
      h: { name: 'Text campaign', campaign: '1' },
      i: { name: 'Odd campaign', campaign: { id: 1 } },
      j: { name: 'Elsewhere', campaign: 2 },
      k: { name: 'Nowhere', campaign: 'none' },
    };
    await Promise.all(
      Object.entries(metas).map(([id, meta]) => call('PUT', `/characters/${id}`, { version: 0, meta, data: '' }, bram)),
    );
    await call('PUT', '/characters/z', { version: 0, meta: { name: 'Ysolde' }, data: '' }, cora);
    // What the app never writes, and no reader can open.
    await db.change(
      "INSERT INTO characters (player_id, id, version, meta, data, updated) SELECT id, 'x', 1, '{\"name\": \"Cut o', '', 0 FROM players WHERE name = 'Bram'",
    );
    const [led] = (await call('GET', '/campaigns', undefined, anna)).body.campaigns as {
      characters: { name: string; player: string }[];
    }[];
    const names = led?.characters.filter(({ player: who }) => who === 'Bram').map(({ name }) => name);
    expect(names?.sort()).toEqual(
      [
        'Moss "the \\ Quiet" 🎲\nÄx',
        long.slice(0, 80),
        'Pip',
        'Half a pair \ud83c',
        'Text campaign',
        'Odd campaign',
      ].sort(),
    );
    expect(led?.characters.at(-1)).toEqual({ name: 'Ysolde', player: 'Cora' });
  });

  it('leaves a character without a choice in its player’s oldest campaign only', async () => {
    const { anna, bram } = await table();
    await db.change(
      "INSERT INTO campaigns (id, group_id, name, gm_player_id, created) SELECT 2, 1, 'Second', id, 0 FROM players WHERE name = 'Anna'",
    );
    await db.change(
      "INSERT INTO campaign_players (campaign_id, player_id) SELECT 2, id FROM players WHERE name = 'Bram'",
    );
    await call('PUT', '/characters/b1', { version: 0, meta: { name: 'Wren' }, data: '' }, bram);
    await call('PUT', '/characters/b2', { version: 0, meta: { name: 'Moss', campaign: 2 }, data: '' }, bram);
    const { campaigns } = (await call('GET', '/campaigns', undefined, anna)).body as {
      campaigns: { characters: unknown }[];
    };
    expect(campaigns.map((campaign) => campaign.characters)).toEqual([
      [{ name: 'Wren', player: 'Bram' }],
      [{ name: 'Moss', player: 'Bram' }],
    ]);
  });

  it('knows only its own routes', async () => {
    const { anna } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    expect((await call('POST', `/offers/${id}/constructor`, {}, anna)).status).toBe(NOT_FOUND);
  });

  it('leaves several wants to the game master, who picks one or starts a roll-off', async () => {
    const { anna, bram, cora, dana } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await answer(bram, id, true);
    await answer(cora, id, true);
    expect((await answer(dana, id, false)).body).toMatchObject({ state: 'contested' });
    expect((await decide(bram, id, { winner: 'Bram' })).status).toBe(FORBIDDEN);
    expect((await decide(anna, id, { winner: 'Zed' })).status).toBe(BAD_REQUEST);
    expect((await decide(anna, id, { winner: 'Cora' })).body).toMatchObject({ state: 'won', winner: 'Cora' });

    const next = (await offer(anna, { name: 'Cloak of Elvenkind' })).body as unknown as Offer;
    await answer(bram, next.id, true);
    await answer(cora, next.id, false);
    await answer(dana, next.id, false);
    // One want is a win at once, so a roll-off needs two.
    const won = (await list(anna)).find((entry) => entry.id === next.id);
    expect(won).toMatchObject({ state: 'won', winner: 'Bram' });

    const third = (await offer(anna, { name: 'Boots of Striding' })).body as unknown as Offer;
    await answer(bram, third.id, true);
    expect((await decide(anna, third.id, { roll: true })).status).toBe(CONFLICT);
    await answer(cora, third.id, true);
    const rolling = await decide(anna, third.id, { roll: true });
    expect(rolling.body).toMatchObject({ state: 'rolling', round: 0 });
    // Dana hadn't answered and isn't in it.
    expect((rolling.body as unknown as Offer).replies.map((reply) => reply.rolling)).toEqual([true, true, false]);
    expect((await call('POST', `/offers/${third.id}/roll`, {}, dana)).status).toBe(CONFLICT);
    const first = await call('POST', `/offers/${third.id}/roll`, {}, bram);
    const roll = (first.body as unknown as Offer).replies[0]?.roll ?? 0;
    expect(roll).toBeGreaterThanOrEqual(1);
    expect(roll).toBeLessThanOrEqual(20);
    expect((await call('POST', `/offers/${third.id}/roll`, {}, bram)).status).toBe(CONFLICT);
    const second = (await call('POST', `/offers/${third.id}/roll`, {}, cora)).body as unknown as Offer;
    // The higher roll wins; a tie starts round 1 for both.
    if (second.state === 'won') {
      const [b, c] = second.replies;
      expect(second.winner).toBe((b?.roll ?? 0) > (c?.roll ?? 0) ? 'Bram' : 'Cora');
    } else {
      expect(second).toMatchObject({ state: 'rolling', round: 1 });
    }
  });

  it('lets the tied roll again and sends the others out', async () => {
    const { anna, bram, cora, dana } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await Promise.all([answer(bram, id, true), answer(cora, id, true), answer(dana, id, true)]);
    await decide(anna, id, { roll: true });
    // Bram and Cora both rolled a 20; Dana rolls last, at most a 20 too.
    await db.change(
      "UPDATE offer_replies SET roll = 20 WHERE offer_id = ? AND player_id IN (SELECT id FROM players WHERE name IN ('Bram', 'Cora'))",
      [id],
    );
    const after = (await call('POST', `/offers/${id}/roll`, {}, dana)).body as unknown as Offer;
    expect(after).toMatchObject({ state: 'rolling', round: 1 });
    expect(after.replies.slice(0, 2)).toEqual([
      expect.objectContaining({ player: 'Bram', rolling: true, roll: null }),
      expect.objectContaining({ player: 'Cora', rolling: true, roll: null }),
    ]);
    expect(after.replies[2]?.roll).toBeNull();
  });

  it('starts a roll-off once: asked again, it keeps the rolls and the round', async () => {
    const { anna, bram, cora, dana } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await Promise.all([answer(bram, id, true), answer(cora, id, true), answer(dana, id, true)]);
    await decide(anna, id, { roll: true });
    const rolled = (await call('POST', `/offers/${id}/roll`, {}, bram)).body as unknown as Offer;
    expect(rolled.replies[0]?.roll).not.toBeNull();
    // The answer to the first request got lost, or the game master's other device still showed the button.
    const again = await decide(anna, id, { roll: true });
    expect(again.status).toBe(OK);
    expect(again.body).toEqual(rolled);

    // In the second round after a tie, Dana is out and stays out.
    await db.change('UPDATE offers SET round = 1 WHERE id = ?', [id]);
    await db.change('UPDATE offer_replies SET roll = NULL, rolling = 0 WHERE offer_id = ? AND player_id = ?', [
      id,
      await idOf('Dana'),
    ]);
    const second = (await decide(anna, id, { roll: true })).body as unknown as Offer;
    expect(second).toMatchObject({ state: 'rolling', round: 1 });
    expect(second.replies.map((reply) => reply.rolling)).toEqual([true, true, false]);
  });

  it('gives an offer for one player to them at once, and hides it from the rest', async () => {
    const { anna, bram, cora } = await table();
    const made = (await offer(anna, { name: 'Wand of Web', to: 'Bram' })).body as unknown as Offer;
    expect(made).toMatchObject({ state: 'won', winner: 'Bram', to: 'Bram' });
    expect(await list(cora)).toEqual([]);
    expect((await answer(cora, made.id, true)).status).toBe(CONFLICT);
    expect((await taken(bram, made.id, { place: 'Wren' })).body).toMatchObject({ state: 'taken' });
  });

  it('lets the game master take a won item back or send it to the Lager, until it is in a character', async () => {
    const { anna, bram } = await table();
    const given = async (name: string) => (await offer(anna, { name, to: 'Bram' })).body as unknown as Offer;
    const back = await given('Wand of Web');
    expect((await decide(bram, back.id, { cancel: true })).status).toBe(FORBIDDEN);
    // Only an end: who gets it was decided.
    expect((await decide(anna, back.id, { winner: 'Bram' })).status).toBe(CONFLICT);
    expect((await decide(anna, back.id, { roll: true })).status).toBe(CONFLICT);
    expect((await decide(anna, back.id, { cancel: true })).body).toMatchObject({ state: 'cancelled', winner: null });
    expect((await taken(bram, back.id, { place: 'Wren' })).status).toBe(CONFLICT);
    expect(await lagerItems(anna)).toEqual([]);

    const away = await given('Rope of Climbing');
    expect((await decide(anna, away.id, { lager: true })).body).toMatchObject({ state: 'lager', winner: null });
    expect((await decide(anna, away.id, { lager: true })).status).toBe(CONFLICT);
    expect(await lagerItems(anna)).toEqual([expect.objectContaining({ name: 'Rope of Climbing', place: 'Lager' })]);

    const worn = await given('Cloak of Elvenkind');
    expect((await taken(bram, worn.id, { place: 'Wren' })).status).toBe(OK);
    expect((await decide(anna, worn.id, { cancel: true })).status).toBe(CONFLICT);
    expect((await decide(anna, worn.id, { lager: true })).status).toBe(CONFLICT);
    expect(await lagerItems(anna)).toHaveLength(2);
  });

  it('puts a won item on record once when it is taken back into the Lager and into a character at once', async () => {
    const { anna, bram } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web', to: 'Bram' })).body as unknown as Offer;
    const both = await Promise.all([decide(anna, id, { lager: true }), taken(bram, id, { place: 'Wren' })]);
    expect(both.map((res) => res.status).sort()).toEqual([OK, CONFLICT]);
    expect(await lagerItems(anna)).toHaveLength(1);
  });

  it('no longer waits for a player who left the campaign', async () => {
    const { anna, bram, cora, dana } = await table();
    const one = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await answer(bram, one.id, true);
    await answer(cora, one.id, false);
    const none = (await offer(anna, { name: 'Rope of Climbing' })).body as unknown as Offer;
    await answer(bram, none.id, false);
    await answer(cora, none.id, false);
    const open = (await offer(anna, { name: 'Cloak of Elvenkind' })).body as unknown as Offer;
    await answer(cora, open.id, true);
    await seats(['Bram', 'Cora']);
    const states = Object.fromEntries((await list(anna)).map((entry) => [entry.name, entry]));
    expect(states['Wand of Web']).toMatchObject({ state: 'won', winner: 'Bram' });
    expect(states['Rope of Climbing']).toMatchObject({ state: 'lager' });
    expect(states['Cloak of Elvenkind']).toMatchObject({ state: 'open', replies: [{ player: 'Bram' }, {}] });
    expect(await lagerItems(anna)).toEqual([expect.objectContaining({ name: 'Rope of Climbing', place: 'Lager' })]);
    // Dana is out of all three; whoever stays is still asked.
    expect(await list(dana)).toEqual([]);
    expect((await answer(dana, open.id, true)).status).toBe(FORBIDDEN);
    expect((await answer(bram, open.id, false)).body).toMatchObject({ state: 'won', winner: 'Cora' });
  });

  it('no longer waits for a player the admin removed, in the answers or in a roll-off', async () => {
    const { anna, bram, cora, dana } = await table();
    const asked = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await answer(bram, asked.id, true);
    await answer(cora, asked.id, false);
    const rolling = (await offer(anna, { name: 'Rope of Climbing' })).body as unknown as Offer;
    await Promise.all([answer(bram, rolling.id, true), answer(cora, rolling.id, true), answer(dana, rolling.id, true)]);
    await decide(anna, rolling.id, { roll: true });
    await adminForm(new URLSearchParams({ removeConfirmed: String(await idOf('Dana')) }));
    const states = Object.fromEntries((await list(anna)).map((entry) => [entry.name, entry]));
    expect(states['Wand of Web']).toMatchObject({ state: 'won', winner: 'Bram' });
    expect(states['Rope of Climbing']).toMatchObject({ state: 'rolling', replies: [{}, {}] });
    // The last one left in the roll-off gets it without a roll.
    await adminForm(new URLSearchParams({ removeConfirmed: String(await idOf('Cora')) }));
    expect((await list(anna)).find((entry) => entry.id === rolling.id)).toMatchObject({ state: 'won', winner: 'Bram' });
  });

  it('keeps an item won by a player the admin removed, for the game master to end', async () => {
    const { anna } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web', to: 'Dana' })).body as unknown as Offer;
    await adminForm(new URLSearchParams({ removeConfirmed: String(await idOf('Dana')) }));
    expect(await list(anna)).toMatchObject([{ state: 'won', winner: null }]);
    expect((await decide(anna, id, { lager: true })).body).toMatchObject({ state: 'lager' });
    expect(await lagerItems(anna)).toHaveLength(1);
  });

  it('gives an item won by a player taken out of the campaign back to the game master', async () => {
    const { anna, bram, cora } = await table();
    // Bram also plays in a second campaign, where he has won something too.
    await db.change(
      "INSERT INTO campaigns (id, group_id, name, gm_player_id, created) SELECT 2, 1, 'Second', id, 0 FROM players WHERE name = 'Anna'",
    );
    await db.change(
      "INSERT INTO campaign_players (campaign_id, player_id) SELECT 2, id FROM players WHERE name = 'Bram'",
    );
    const here = (await offer(anna, { name: 'Wand of Web', to: 'Bram' })).body as unknown as Offer;
    const there = (await offer(anna, { campaign: 2, name: 'Rope', to: 'Bram' })).body as unknown as Offer;
    const hers = (await offer(anna, { name: 'Cloak', to: 'Cora' })).body as unknown as Offer;
    await seats(['Cora', 'Dana']);
    expect((await list(bram)).map((entry) => entry.id)).toEqual([there.id]);
    expect((await taken(bram, here.id, { place: 'Wren' })).status).toBe(CONFLICT);
    expect(await lagerItems(anna)).toEqual([]);
    // It stays in the game master's list until they end it, however long that takes.
    now += OFFER_KEEP_MS + 1;
    expect((await list(anna)).find((entry) => entry.id === here.id)).toMatchObject({ state: 'won', winner: null });
    // Back in the campaign, Bram has no claim to it any more; what the others won is untouched.
    await seats(['Bram', 'Cora', 'Dana']);
    expect((await taken(bram, here.id, { place: 'Wren' })).status).toBe(CONFLICT);
    expect((await decide(anna, here.id, { cancel: true })).body).toMatchObject({ state: 'cancelled' });
    expect((await taken(bram, there.id, { place: 'Wren' })).status).toBe(OK);
    expect((await taken(cora, hers.id, { place: 'Ysolde' })).status).toBe(OK);
  });

  it('lets a player who now leads the campaign keep what they won, but nobody without a seat in it', async () => {
    const { anna, bram } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web', to: 'Bram' })).body as unknown as Offer;
    const form = new URLSearchParams({ savePlayers: '1', 'name-1': 'Ashfall', 'gm-1': String(await idOf('Bram')) });
    form.append('players-1', String(await idOf('Cora')));
    await adminForm(form);
    expect(await list(bram)).toMatchObject([{ id, state: 'won', winner: 'Bram' }]);
    // A seat gone without the admin page.
    await db.change('UPDATE campaigns SET gm_player_id = NULL WHERE id = 1');
    expect(await list(bram)).toEqual([]);
    expect((await taken(bram, id, { place: 'Wren' })).status).toBe(CONFLICT);
    await db.change(
      "INSERT INTO campaign_players (campaign_id, player_id) SELECT 1, id FROM players WHERE name = 'Bram'",
    );
    expect((await taken(bram, id, { place: 'Wren' })).status).toBe(OK);
  });

  it('deletes offers that ended a month ago, and never one that still runs', async () => {
    const { anna } = await table();
    const made = async (body: Record<string, unknown>) => ((await offer(anna, body)).body as unknown as Offer).id;
    const ended = await made({ name: 'Wand of Web' });
    await decide(anna, ended, { cancel: true });
    const open = await made({ name: 'Rope' });
    const won = await made({ name: 'Cloak', to: 'Bram' });
    const ids = async () => (await db.rows<{ id: number }>('SELECT id FROM offers ORDER BY id')).map((row) => row.id);
    const DAY = 24 * 60 * 60 * 1000;
    now += 29 * DAY;
    await list(anna);
    expect(await ids()).toEqual([ended, open, won]);
    now += 2 * DAY;
    await list(anna);
    expect(await ids()).toEqual([open, won]);
    expect((await list(anna)).map((entry) => entry.id)).toEqual([open, won]);
  });

  it('refuses more won items than a campaign may leave lying', async () => {
    const { anna } = await table();
    const { id } = (await offer(anna, { name: 'Wand of Web', to: 'Bram' })).body as unknown as Offer;
    await db.change(
      `INSERT INTO offers (campaign_id, name, note, state, created, updated) VALUES ${Array.from(
        { length: OFFER_LIMITS.won - 1 },
        () => "(1, 'x', '', 'won', ?, ?)",
      ).join(', ')}`,
      Array<number>(2 * (OFFER_LIMITS.won - 1)).fill(now),
    );
    expect((await offer(anna, { name: 'One too many', to: 'Bram' })).status).toBe(CONFLICT);
    // Ending one makes room again.
    expect((await decide(anna, id, { lager: true })).status).toBe(OK);
    expect((await offer(anna, { name: 'Fits now', to: 'Bram' })).status).toBe(OK);
    expect((await offer(anna, { name: 'One too many', to: 'Bram' })).status).toBe(CONFLICT);
    // Left lying for a month, they are in nobody's way, and still there for their winners.
    now += WON_COUNTS_MS;
    expect((await offer(anna, { name: 'A month later', to: 'Bram' })).status).toBe(OK);
    expect(await list(anna)).toHaveLength(OFFER_LIMITS.won + 1);
  });

  it('keeps ended offers in the list for an hour, running ones for good', async () => {
    const { anna, bram } = await table();
    const ended = (await offer(anna, { name: 'Wand of Web' })).body as unknown as Offer;
    await decide(anna, ended.id, { cancel: true });
    const running = (await offer(anna, { name: 'Rope' })).body as unknown as Offer;
    expect((await list(bram)).map((entry) => entry.state)).toEqual(['cancelled', 'open']);
    now += OFFER_KEEP_MS + 1;
    expect((await list(bram)).map((entry) => entry.id)).toEqual([running.id]);
  });

  it('refuses more open offers than a campaign may have', async () => {
    const { anna } = await table();
    await db.change(
      `INSERT INTO offers (campaign_id, name, note, state, created, updated) VALUES ${Array.from(
        { length: OFFER_LIMITS.open },
        () => "(1, 'x', '', 'open', 0, 0)",
      ).join(', ')}`,
    );
    expect((await offer(anna, { name: 'One too many' })).status).toBe(CONFLICT);
  });

  it('tells each player only their own turn news, and refuses anyone but the game master', async () => {
    const { anna, bram, cora, dana } = await table();
    const turns = async (token: string) => (await call('GET', '/turns', undefined, token)).body.turns as TurnNews[];
    const send = (token: string, body: Record<string, unknown>) => call('PUT', '/turns/1', body, token);
    expect(await turns(bram)).toEqual([]);
    const fight = { round: 3, now: 'Bram', nowName: 'Wren', next: 'Cora', nextName: 'Ysolde' };
    expect((await send(anna, fight)).status).toBe(OK);
    expect(await turns(bram)).toEqual([{ campaign: 1, round: 3, state: 'now', name: 'Wren', after: '', updated: now }]);
    expect(await turns(cora)).toMatchObject([{ state: 'next', name: 'Ysolde', after: 'Wren' }]);
    expect(await turns(dana)).toEqual([]);
    // A monster's turn: nobody has it, Bram is next after it.
    now += 1000;
    await send(anna, { round: 3, now: null, nowName: 'Goblin Boss', next: 'Bram', nextName: 'Wren' });
    expect(await turns(bram)).toMatchObject([{ state: 'next', after: 'Goblin Boss' }]);
    expect(await turns(cora)).toEqual([]);
    // Players can't send, nor name someone outside the campaign; an odd round is refused.
    expect((await send(bram, fight)).status).toBe(FORBIDDEN);
    expect((await call('PUT', '/turns/2', fight, anna)).status).toBe(FORBIDDEN);
    expect((await send(anna, { ...fight, now: 'Eskil' })).status).toBe(BAD_REQUEST);
    expect((await send(anna, { ...fight, round: 0 })).status).toBe(BAD_REQUEST);
    expect((await send(anna, { ...fight, nowName: 'x'.repeat(81) })).status).toBe(BAD_REQUEST);
    expect((await call('GET', '/turns/1', undefined, bram)).status).toBe(NOT_FOUND);
    // An open page asks for both, and for its Lager's version, in one request.
    await offer(anna, { name: 'Wand of Web' });
    const news = async (token: string, query = '') => (await call('GET', `/news${query}`, undefined, token)).body;
    expect(await news(bram)).toEqual({ offers: await list(bram), turns: await turns(bram) });
    expect((await list(bram)).length + (await turns(bram)).length).toBe(2);
    const { version } = (await call('GET', '/lager?campaign=1', undefined, bram)).body;
    expect(await news(bram, '?lager=1')).toMatchObject({ lager: version, offers: [{ name: 'Wand of Web' }] });
    expect(await news(bram, '?lager=first')).toMatchObject({ lager: version });
    // Out of that campaign, the rest still comes.
    expect(await news(bram, '?lager=99')).toMatchObject({ lager: null, offers: [{ name: 'Wand of Web' }] });
    expect((await call('GET', '/news?lager=x', undefined, bram)).status).toBe(BAD_REQUEST);
    expect((await call('GET', '/news')).status).toBe(401);
    // Left open for hours, the bar goes; ended, it goes at once.
    now += TURN_KEEP_MS + 1;
    expect(await turns(bram)).toEqual([]);
    await send(anna, fight);
    expect((await call('DELETE', '/turns/1', undefined, bram)).status).toBe(FORBIDDEN);
    expect((await call('DELETE', '/turns/1', undefined, anna)).status).toBe(OK);
    expect(await turns(bram)).toEqual([]);
  });
});
