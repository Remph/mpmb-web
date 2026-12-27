// The service against a real MySQL or MariaDB: the SQL is most of what can go wrong. Runs when TEST_DB_HOST,
// TEST_DB_NAME, TEST_DB_USER and TEST_DB_PASSWORD name an empty database it may wipe (server/README.md, "Tests");
// skipped otherwise. The clock is the test's, so leases and lock-outs run out without waiting.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_OVERALL,
  LONGEST_WINDOW_MS,
  MAX_FAILURES,
  SIGN_IN_ALL_KEY,
  SIGN_IN_OVERALL,
  WIDE_NETWORK,
  WINDOW_MS,
} from './attempts.ts';
import { CODE_WORDS } from './codes.ts';
import { service, SWEEP_EVERY_MS } from './app.ts';
import { connect, migrate, type Db } from './db.ts';
import { REQUESTS_MAX } from './lager.ts';
import { CAPS, LEASE_MS, META_LIMIT } from './sync.ts';

const env = process.env;
const settings = {
  DB_HOST: env.TEST_DB_HOST,
  DB_NAME: env.TEST_DB_NAME,
  DB_USER: env.TEST_DB_USER,
  DB_PASSWORD: env.TEST_DB_PASSWORD,
};
const ADMIN = 'admin secret';
/** The app's origin, as ALLOWED_ORIGINS names it. */
const APP_ORIGIN = 'https://app.example.org';
const START = Date.parse('2026-11-15T12:00:00Z');
const ONE_MS = 1;
const FIRST = 1;
const SECOND = 2;
const THIRD = 3;
/** The schema's newest version (db.ts STEPS): the sync tables, the Lager, then its items' rarity. */
const LATEST = 7;
const ID = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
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

const OK = 200;
const NO_CONTENT = 204;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const PAYLOAD_TOO_LARGE = 413;
const CONFLICT = 409;
const LOCKED = 423;
const TOO_MANY = 429;

let db: Db;
let server: Server;
let base: string;
let now = START;
/** Runs before each of the service's transactions starts: a test can let another request in first. */
let beforeTransaction: () => Promise<void> = () => Promise.resolve();
/** Gets what each of the service's reads outside a transaction brings back. */
let onRead: (rows: unknown[]) => void = () => undefined;

interface Answer {
  status: number;
  body: Record<string, unknown>;
  headers: Headers;
}

async function call(method: string, path: string, body?: unknown, token?: string, origin?: string): Promise<Answer> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (origin) headers.Origin = origin;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {}, headers: res.headers };
}

/** Posts the admin form, as the address in `forwarded` (X-Forwarded-For) when given; returns the page. */
async function admin(fields: Record<string, string>, forwarded?: string): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    'Accept-Language': 'en',
  };
  if (forwarded) headers['X-Forwarded-For'] = forwarded;
  const res = await fetch(`${base}/admin`, { method: 'POST', headers, body: new URLSearchParams(fields).toString() });
  return res.text();
}

/** POST /login with `code`, as the address in `forwarded` (X-Forwarded-For); returns the status. */
async function loginFrom(code: string, forwarded: string): Promise<number> {
  const res = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': forwarded },
    body: JSON.stringify({ code, device: 'Laptop' }),
  });
  await res.text();
  return res.status;
}

/** Runs `work` for 0 … count-1, one after another. */
async function inTurn(count: number, work: (index: number) => Promise<unknown>): Promise<void> {
  await Array.from({ length: count }).reduce<Promise<unknown>>(
    (before, _, index) => before.then(() => work(index)),
    Promise.resolve(),
  );
}

const WRONG = 'abandon ability able zoo';

/** The text in `page` after `before` up to `after`, or '' when `before` isn't there. */
function between(page: string, before: string, after: string): string {
  const start = page.indexOf(before);
  if (start < 0) return '';
  const rest = page.slice(start + before.length);
  return rest.slice(0, rest.indexOf(after));
}

/** Adds a player to the first group and its first campaign on the admin page; returns the invite's token. */
async function invite(name: string): Promise<string> {
  const page = await admin({ password: ADMIN, addPlayer: '1', 'playerName-1': name, 'join-1': '1' });
  const token = between(page, '#/join/', '<');
  if (!token) throw new Error(`no invite link in the page: ${page}`);
  return token;
}

/**
 * Adds a player and returns their code, the way a player gets it: the invite link opened on a device. That device is
 * forgotten again, so a test counts only the devices it signs in itself.
 */
async function addPlayer(name: string): Promise<string> {
  const { status, body } = await call('POST', '/join', { invite: await invite(name), device: 'Invite' });
  expect(status).toBe(OK);
  await call('DELETE', `/devices/${String(body.device)}`, undefined, body.token as string);
  return body.code as string;
}

async function signIn(code: string, device: string): Promise<string> {
  const { status, body } = await call('POST', '/login', { code, device });
  expect(status).toBe(OK);
  return body.token as string;
}

/** The addresses and networks with a count of their own (everyone's together left out), in order. */
async function countedAddresses(): Promise<string[]> {
  const rows = await db.rows<{ address: string }>('SELECT address FROM attempts WHERE address <> ?', [SIGN_IN_ALL_KEY]);
  // Sorted here: MySQL and MariaDB order ":" differently.
  return rows.map((row) => row.address).sort();
}

/** Sets a count as if that many tries had been made just now. */
const counted = (key: string, failures: number) =>
  db.change('REPLACE INTO attempts (address, failures, since) VALUES (?, ?, ?)', [key, failures, now]);

const save = (token: string, version: number, data: string, id = ID) =>
  call('PUT', `/characters/${id}`, { version, meta: { name: 'Paladin' }, data }, token);

describe.skipIf(!settings.DB_HOST)('the sync service on a real database', () => {
  beforeAll(async () => {
    db = connect(settings) as Db;
  });

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    now = START;
    beforeTransaction = () => Promise.resolve();
    // A clean database each time, and a new service whose migration builds the tables again on its first request.
    // One statement, children before the tables they point to (the pool's connections don't share settings).
    await db.change(`DROP TABLE IF EXISTS ${TABLES.join(', ')}`);
    const watched: Db = {
      ...db,
      rows: async <T>(...query: Parameters<Db['rows']>) => {
        const found = await db.rows<T>(...query);
        onRead(found);
        return found;
      },
      transaction: async (work) => {
        await beforeTransaction();
        return db.transaction(work);
      },
    };
    const { handle } = service(
      { ...settings, ADMIN_PASSWORD: ADMIN, ALLOWED_ORIGINS: APP_ORIGIN, APP_URL: `${APP_ORIGIN}/mpmb` },
      watched,
      () => now,
    );
    server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    // Not "localhost": that is ::1 on some machines, and an IPv6 caller leaves a count for its wide network too.
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('builds its tables and says it is connected', async () => {
    const { status, body } = await call('GET', '/health');
    expect(status).toBe(OK);
    expect(body.database).toBe('connected');
    expect((await call('GET', '/api/health')).body.database).toBe('connected');
  });

  it('brings the tables up to date again after a step that stopped halfway, or two starts at once', async () => {
    // Two processes starting together (Passenger may run more than one), then a step that only got its first table.
    await Promise.all([migrate(db), migrate(db)]);
    await db.change('DROP TABLE attempts');
    await db.change('UPDATE schema_version SET version = 0');
    expect(await migrate(db)).toBe(LATEST);
    expect(await db.rows('SELECT id, version FROM schema_version')).toEqual([{ id: FIRST, version: LATEST }]);
    expect(await db.rows('SELECT * FROM attempts')).toEqual([]);
  });

  it('gives a new player a code once, and refuses a wrong admin password', async () => {
    expect(await admin({ password: 'wrong', action: 'list' })).toContain('Wrong password.');
    const code = await addPlayer('Aria');
    expect(code.split('-')).toHaveLength(CODE_WORDS);
    expect(await admin({ password: ADMIN, addPlayer: '1', 'playerName-1': 'Aria' })).toContain('That name is taken.');
    const list = await admin({ password: ADMIN, action: 'list' });
    expect(list).toContain('Aria');
    expect(list).not.toContain(code);
  });

  it('opens an invite link once, also when two devices open it at the same moment', async () => {
    const token = await invite('Aria');
    const answers = await Promise.all(
      ['Laptop', 'Phone'].map((device) => call('POST', '/join', { invite: token, device })),
    );
    expect(answers.map((answer) => answer.status).sort()).toEqual([OK, UNAUTHORIZED]);
    const [devices] = await db.rows<{ n: number }>('SELECT COUNT(*) AS n FROM devices');
    expect(Number(devices?.n)).toBe(1);
    expect((await call('POST', '/join', { invite: token, device: 'Later' })).status).toBe(UNAUTHORIZED);
  });

  it('signs a device in with the code however it is typed, and refuses a wrong one', async () => {
    const code = await addPlayer('Aria');
    const typed = code.toUpperCase().replaceAll('-', '  ');
    const { status, body } = await call('POST', '/login', { code: typed, device: 'Laptop' });
    expect(status).toBe(OK);
    expect(body.player).toBe('Aria');
    expect((await call('POST', '/login', { code: 'abandon ability able zoo' })).status).toBe(UNAUTHORIZED);
    expect((await call('GET', '/characters')).status).toBe(UNAUTHORIZED);
    expect((await call('GET', '/characters', undefined, 'made-up')).body.error).toBe('signed out');
  });

  it('locks an address out after too many wrong codes, until the window has passed', async () => {
    const code = await addPlayer('Aria');
    await Array.from({ length: MAX_FAILURES }).reduce<Promise<unknown>>(
      (before) => before.then(() => call('POST', '/login', { code: 'abandon ability able zoo' })),
      Promise.resolve(),
    );
    const locked = await call('POST', '/login', { code });
    expect(locked.status).toBe(TOO_MANY);
    expect(locked.body.retryAfter).toBeGreaterThan(0);
    now += WINDOW_MS;
    expect((await call('POST', '/login', { code })).status).toBe(OK);
  });

  it('counts by the address the web server added, whatever the caller puts in front of it', async () => {
    const code = await addPlayer('Aria');
    // Made-up entries in front of the real (last) one: a new one each time still counts as the same caller.
    await inTurn(MAX_FAILURES, (index) => loginFrom(WRONG, `10.9.9.${index}, 203.0.113.7`));
    expect(await loginFrom(code, `198.51.100.1, 203.0.113.7`)).toBe(TOO_MANY);
    // Another caller still has its tries.
    expect(await loginFrom(code, '203.0.113.8')).toBe(OK);
  });

  it('still counts a caller whose address is longer than the table’s column', async () => {
    const code = await addPlayer('Aria');
    const long = 'x'.repeat(200);
    await inTurn(MAX_FAILURES, () => loginFrom(WRONG, long));
    expect(await loginFrom(code, long)).toBe(TOO_MANY);
    // Cut to the column's length: the key it was counted under.
    expect((await countedAddresses()).map((address) => address.length)).toEqual([80]);
  });

  it('forgets the address of a wrong code once its count can no longer matter', async () => {
    await addPlayer('Aria');
    expect(await loginFrom(WRONG, '203.0.113.20')).toBe(UNAUTHORIZED);
    // Within the hour the count stays, so the lock-out still works.
    now += WINDOW_MS;
    expect(await loginFrom(WRONG, '203.0.113.21')).toBe(UNAUTHORIZED);
    expect(await countedAddresses()).toEqual(['login:203.0.113.20', 'login:203.0.113.21']);
    // Past the longest window and the next sweep, the next request deletes both old counts.
    now += LONGEST_WINDOW_MS + SWEEP_EVERY_MS;
    expect(await loginFrom(WRONG, '203.0.113.22')).toBe(UNAUTHORIZED);
    expect(await countedAddresses()).toEqual(['login:203.0.113.22']);
  });

  it('counts an IPv6 caller by the network, not by the single address', async () => {
    const code = await addPlayer('Aria');
    await inTurn(MAX_FAILURES, (index) => loginFrom(WRONG, `2001:db8:1:2::${index}`));
    expect(await loginFrom(code, '2001:db8:1:2:ffff::1')).toBe(TOO_MANY);
    // The network next door still has its tries, and its right code forgets its own count only.
    expect(await loginFrom(WRONG, '2001:db8:1:3::1')).toBe(UNAUTHORIZED);
    expect(await loginFrom(code, '2001:db8:1:3::2')).toBe(OK);
    expect(await countedAddresses()).toEqual(['login:2001:db8:1:2::/64', 'login:2001:db8:1::/48'].sort());
    // An IPv4 address is the same one when it is written as IPv6.
    await inTurn(MAX_FAILURES, () => loginFrom(WRONG, '::ffff:203.0.113.7'));
    expect(await loginFrom(code, '203.0.113.7')).toBe(TOO_MANY);
    expect(await loginFrom(code, '::ffff:203.0.113.8')).toBe(OK);
  });

  it('has a limit for a wide IPv6 network and one for everyone, each out of a single caller’s reach', async () => {
    const code = await addPlayer('Aria');
    expect(WIDE_NETWORK.max).toBeGreaterThan(MAX_FAILURES);
    expect(SIGN_IN_OVERALL.max).toBeGreaterThanOrEqual(WIDE_NETWORK.max * MAX_FAILURES);
    await counted('login:2001:db8:1::/48', WIDE_NETWORK.max);
    expect(await loginFrom(code, '2001:db8:1:9::1')).toBe(TOO_MANY);
    expect(await loginFrom(code, '2001:db8:2:9::1')).toBe(OK);
    // The last one before everyone waits, then the first that does; it leaves no count of its own.
    await counted(SIGN_IN_ALL_KEY, SIGN_IN_OVERALL.max - 1);
    expect(await loginFrom(WRONG, '203.0.113.30')).toBe(UNAUTHORIZED);
    expect(await loginFrom(code, '203.0.113.31')).toBe(TOO_MANY);
    expect(await countedAddresses()).not.toContain('login:203.0.113.31');
    now += SIGN_IN_OVERALL.windowMs;
    expect(await loginFrom(code, '203.0.113.31')).toBe(OK);
  });

  it('takes a right code off the shared counts again, and leaves the wrong tries of others in them', async () => {
    const code = await addPlayer('Aria');
    const wide = 'login:2001:db8:1::/48';
    await counted(SIGN_IN_ALL_KEY, 7);
    await counted(wide, 3);
    await inTurn(MAX_FAILURES + 1, () => loginFrom(code, '2001:db8:1:2::1'));
    const shared = await db.rows('SELECT address, failures FROM attempts ORDER BY failures');
    expect(shared).toEqual([
      { address: wide, failures: 3 },
      { address: SIGN_IN_ALL_KEY, failures: 7 },
    ]);
  });

  it('keeps the newest request ids of the Lager', async () => {
    await call('GET', '/characters');
    const extra = 5;
    // Ids 1 … REQUESTS_MAX + extra, one a millisecond.
    await db.change(
      `INSERT INTO lager_requests (id, at) WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
       SELECT CONCAT('r-', (a.i - 1) * 1000 + b.i), (a.i - 1) * 1000 + b.i FROM n a JOIN n b
       WHERE (a.i - 1) * 1000 + b.i <= ?`,
      [REQUESTS_MAX + extra],
    );
    now += SWEEP_EVERY_MS;
    await call('GET', '/characters');
    const [left] = await db.rows<{ n: number; first: number }>(
      'SELECT COUNT(*) AS n, MIN(at) AS first FROM lager_requests',
    );
    expect([Number(left?.n), Number(left?.first)]).toEqual([REQUESTS_MAX, extra + 1]);
  });

  it('checks no more than the allowed codes from a burst sent at the same moment', async () => {
    await addPlayer('Aria');
    const burst = 40;
    const statuses = await Promise.all(Array.from({ length: burst }, () => loginFrom(WRONG, '203.0.113.9')));
    expect(statuses.filter((status) => status === UNAUTHORIZED).length).toBeLessThanOrEqual(MAX_FAILURES);
    expect(statuses.filter((status) => status === TOO_MANY).length).toBeGreaterThanOrEqual(burst - MAX_FAILURES);
    expect(statuses.every((status) => status === UNAUTHORIZED || status === TOO_MANY)).toBe(true);
  });

  it('reads no more than a small body at /login', async () => {
    const big = await call('POST', '/login', { code: 'x'.repeat(5000), device: 'Laptop' });
    expect(big.status).toBe(PAYLOAD_TOO_LARGE);
  });

  it('stops wrong admin passwords from all addresses together at the overall ceiling', async () => {
    await addPlayer('Aria');
    // Fresh addresses each round of the per-address limit, until the overall ceiling is used up.
    const rounds = ADMIN_OVERALL.max / MAX_FAILURES;
    await inTurn(rounds * MAX_FAILURES, (index) =>
      admin({ password: 'wrong', action: 'list' }, `203.0.113.${Math.floor(index / MAX_FAILURES)}`),
    );
    const fresh = '198.51.100.50';
    expect(await admin({ password: ADMIN, action: 'list' }, fresh)).toContain('from everyone together');
    now += ADMIN_OVERALL.windowMs;
    const page = await admin({ password: ADMIN, action: 'list' }, fresh);
    expect(page).toContain('Aria');
    // A right password forgets the overall count.
    expect(await db.rows("SELECT * FROM attempts WHERE address = 'admin-all'")).toEqual([]);
  });

  it('keeps each player under the caps for characters and devices', async () => {
    const code = await addPlayer('Aria');
    const token = await signIn(code, 'Laptop');
    const [player] = await db.rows<{ id: number }>('SELECT id FROM players');
    const playerId = player?.id ?? 0;
    // Straight into the table: the cap's worth of characters, one of them ID.
    const ids = Array.from({ length: CAPS.characters }, (_, index) => (index === 0 ? ID : `cap-${index}`));
    await db.change(
      `INSERT INTO characters (player_id, id, version, deleted, meta, data, updated) VALUES ${ids
        .map(() => '(?, ?, 1, 0, ?, ?, ?)')
        .join(', ')}`,
      ids.flatMap((id) => [playerId, id, '{}', 'x', now]),
    );
    const refused = await save(token, 0, 'one too many', 'cap-new');
    expect(refused.status).toBe(FORBIDDEN);
    expect(refused.body).toEqual({ error: 'too many characters', max: CAPS.characters });
    // At the cap, the ones there still save.
    expect((await save(token, FIRST, 'still saves')).body.version).toBe(SECOND);
    // A deleted one makes room; bringing it back takes that room again.
    expect((await call('DELETE', '/characters/cap-1', { version: FIRST }, token)).status).toBe(OK);
    expect((await save(token, 0, 'fits now', 'cap-new')).status).toBe(OK);
    expect((await save(token, SECOND, 'back again', 'cap-1')).status).toBe(FORBIDDEN);

    // Devices: the cap's worth signed in (one through the service above), then one more is refused.
    const others = Array.from({ length: CAPS.devices - 1 }, (_, index) => index);
    await db.change(
      `INSERT INTO devices (player_id, token_hash, name, created, last_seen) VALUES ${others
        .map(() => '(?, ?, ?, ?, ?)')
        .join(', ')}`,
      others.flatMap((index) => [playerId, String(index).padStart(64, '0'), `Device ${index}`, now, now]),
    );
    const full = await call('POST', '/login', { code, device: 'One more' });
    expect(full.status).toBe(FORBIDDEN);
    expect(full.body).toEqual({ error: 'too many devices', max: CAPS.devices });
    // A right code that hit the cap still clears the address's wrong tries.
    expect(await countedAddresses()).toEqual([]);
  });

  it('keeps each player under the cap for megabytes', async () => {
    const token = await signIn(await addPlayer('Aria'), 'Laptop');
    const kept = CAPS.megabytes;
    // A cap of one megabyte, so the test doesn't move hundreds of them.
    CAPS.megabytes = 1;
    try {
      const kib = (n: number): string => 'x'.repeat(n * 1024);
      expect((await save(token, 0, kib(600), 'other')).status).toBe(OK);
      const refused = await save(token, 0, kib(500));
      expect(refused.status).toBe(FORBIDDEN);
      expect(refused.body).toEqual({ error: 'too much data', max: 1 });
      expect((await save(token, 0, kib(300))).body.version).toBe(FIRST);
      // A save counts in place of the character's old one, not on top of it.
      expect((await save(token, FIRST, kib(400))).body.version).toBe(SECOND);
      // Bytes, not letters: 200 Ki euro signs of three bytes each are 600 KiB.
      expect((await save(token, SECOND, '€'.repeat(200 * 1024))).status).toBe(FORBIDDEN);
      // A deleted character keeps no save, so it makes room.
      expect((await call('DELETE', '/characters/other', { version: FIRST }, token)).status).toBe(OK);
      expect((await save(token, SECOND, kib(900))).body.version).toBe(THIRD);
    } finally {
      CAPS.megabytes = kept;
    }
  });

  it('keeps each player’s list entries under their cap, also when many come at once', async () => {
    const token = await signIn(await addPlayer('Aria'), 'Laptop');
    const kept = CAPS.listMegabytes;
    CAPS.listMegabytes = 1;
    try {
      const put = (id: string, version: number, kib: number) =>
        call('PUT', `/characters/${id}`, { version, meta: { portrait: 'x'.repeat(kib * 1024) }, data: '' }, token);
      const many = await Promise.all(Array.from({ length: 12 }, (_, index) => put(`c-${index}`, 0, 200)));
      const saved = many.flatMap(({ status }, index) => (status === OK ? [`c-${index}`] : []));
      expect(saved).toHaveLength(5);
      expect(many.find(({ status }) => status === FORBIDDEN)?.body).toEqual({ error: 'too much data', max: 1 });
      const [one = '', other = ''] = saved;
      // One that is there saves on as long as its entry doesn't grow, also in a list over the cap.
      CAPS.listMegabytes = 0.5;
      expect((await put(one, FIRST, 200)).body.version).toBe(SECOND);
      expect((await put(one, SECOND, 201)).status).toBe(FORBIDDEN);
      CAPS.listMegabytes = 1;
      expect((await put(one, SECOND, 240)).status).toBe(FORBIDDEN);
      // A deleted one makes room.
      expect((await call('DELETE', `/characters/${other}`, { version: FIRST }, token)).status).toBe(OK);
      expect((await put(one, SECOND, 240)).status).toBe(OK);
    } finally {
      CAPS.listMegabytes = kept;
    }
  });

  it('names, with DB_DEBUG=1, who the database sees the service as', async () => {
    const { handle } = service({ ...settings, DB_DEBUG: '1' }, db, () => now);
    const debugServer = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => debugServer.listen(0, resolve));
    try {
      const res = await fetch(`http://localhost:${(debugServer.address() as AddressInfo).port}/health`);
      const body = (await res.json()) as { database: string; databaseDebug: { connectedAs: string } };
      expect(body.database).toBe('connected');
      expect(body.databaseDebug.connectedAs).toMatch(new RegExp(`^${settings.DB_USER}@`));
    } finally {
      await new Promise((resolve) => debugServer.close(resolve));
    }
    expect((await call('GET', '/health')).body).not.toHaveProperty('databaseDebug');
  });

  it('saves only over the version a device started from', async () => {
    const token = await signIn(await addPlayer('Aria'), 'Laptop');
    expect((await save(token, 0, 'first')).body).toEqual({ version: FIRST, updated: now });
    expect((await save(token, 0, 'made twice')).status).toBe(CONFLICT);
    now += ONE_MS;
    expect((await save(token, FIRST, 'second')).body.version).toBe(SECOND);
    const stale = await save(token, FIRST, 'from an old copy');
    expect(stale.status).toBe(CONFLICT);
    expect(stale.body).toMatchObject({ error: 'newer version', version: SECOND, device: 'Laptop', deleted: false });
    const { body } = await call('GET', `/characters/${ID}`, undefined, token);
    expect(body).toMatchObject({ version: SECOND, data: 'second', meta: { name: 'Paladin' }, deleted: false });
  });

  it('turns down bad ids, bodies and oversized lists', async () => {
    const token = await signIn(await addPlayer('Aria'), 'Laptop');
    expect((await save(token, 0, 'x', 'not/an id')).status).toBe(NOT_FOUND);
    expect((await save(token, 0, 'x', 'semi;colon')).status).toBe(BAD_REQUEST);
    expect((await call('PUT', `/characters/${ID}`, { version: -1, meta: {}, data: '' }, token)).status).toBe(
      BAD_REQUEST,
    );
    const big = { version: 0, meta: { portrait: 'x'.repeat(META_LIMIT) }, data: '' };
    expect((await call('PUT', `/characters/${ID}`, big, token)).body.error).toBe('meta too large');
    expect((await call('GET', `/characters/${ID}`, undefined, token)).status).toBe(NOT_FOUND);
  });

  it('lets one device hold a character, and another read it or take over', async () => {
    const code = await addPlayer('Aria');
    const laptop = await signIn(code, 'Laptop');
    const ipad = await signIn(code, 'iPad');
    await save(laptop, 0, 'first');
    const held = await call('POST', `/characters/${ID}/lease`, {}, laptop);
    expect(held.body).toEqual({ since: START, until: START + LEASE_MS });
    now += ONE_MS;
    // Renewing keeps the start, so the other device can say "open since …".
    expect((await call('POST', `/characters/${ID}/lease`, {}, laptop)).body.since).toBe(START);

    const refused = await call('POST', `/characters/${ID}/lease`, {}, ipad);
    expect(refused.status).toBe(LOCKED);
    expect(refused.body.lease).toMatchObject({ device: 'Laptop', since: START });
    expect((await save(ipad, FIRST, 'not while the laptop has it')).status).toBe(LOCKED);
    const list = await call('GET', '/characters', undefined, ipad);
    expect(list.body.characters).toMatchObject([{ id: ID, lease: { device: 'Laptop' } }]);

    expect((await call('POST', `/characters/${ID}/lease`, { takeOver: true }, ipad)).status).toBe(OK);
    expect((await call('POST', `/characters/${ID}/lease`, {}, laptop)).status).toBe(LOCKED);
    expect((await save(ipad, FIRST, 'taken over')).body.version).toBe(SECOND);

    expect((await call('DELETE', `/characters/${ID}/lease`, undefined, ipad)).status).toBe(NO_CONTENT);
    expect((await call('POST', `/characters/${ID}/lease`, {}, laptop)).status).toBe(OK);
  });

  it('lets a lease run out when its device stops renewing', async () => {
    const code = await addPlayer('Aria');
    const laptop = await signIn(code, 'Laptop');
    const ipad = await signIn(code, 'iPad');
    await save(laptop, 0, 'first');
    await call('POST', `/characters/${ID}/lease`, {}, laptop);
    now += LEASE_MS;
    expect((await call('POST', `/characters/${ID}/lease`, {}, ipad)).body.since).toBe(now);
  });

  it('reads the sheet only for the device that loads it, not to renew, refuse or delete', async () => {
    const code = await addPlayer('Aria');
    const laptop = await signIn(code, 'Laptop');
    const ipad = await signIn(code, 'iPad');
    const sheet = 'the whole sheet';
    await save(laptop, 0, sheet);
    let read = '';
    onRead = (rows) => {
      read += JSON.stringify(rows);
    };
    try {
      expect((await call('POST', `/characters/${ID}/lease`, {}, laptop)).status).toBe(OK);
      expect((await call('POST', `/characters/${ID}/lease`, {}, laptop)).status).toBe(OK);
      expect((await call('POST', `/characters/${ID}/lease`, {}, ipad)).status).toBe(LOCKED);
      expect((await call('DELETE', `/characters/${ID}`, { version: SECOND }, laptop)).status).toBe(CONFLICT);
      expect(read).not.toContain(sheet);
      expect((await call('GET', `/characters/${ID}`, undefined, ipad)).body.data).toBe(sheet);
      expect(read).toContain(sheet);
    } finally {
      onRead = () => undefined;
    }
  });

  it('keeps a deleted character as a mark the other devices see', async () => {
    const code = await addPlayer('Aria');
    const laptop = await signIn(code, 'Laptop');
    await save(laptop, 0, 'first');
    expect((await call('DELETE', `/characters/${ID}`, { version: FIRST }, laptop)).body.version).toBe(SECOND);
    const { body } = await call('GET', `/characters/${ID}`, undefined, laptop);
    expect(body).toMatchObject({ deleted: true, data: '', meta: {} });
    expect((await save(laptop, FIRST, 'from before the delete')).body).toMatchObject({
      error: 'newer version',
      deleted: true,
    });
    expect((await call('POST', `/characters/${ID}/lease`, {}, laptop)).status).toBe(CONFLICT);
  });

  it('keeps of a deleted character’s list entry only when it changed last, and takes a newer copy over it', async () => {
    const token = await signIn(await addPlayer('Aria'), 'Laptop');
    const updated = new Date(START).toISOString();
    const meta = { name: 'Paladin', portrait: 'data:image/png;base64,AAAA', updated };
    const put = (version: number) => call('PUT', `/characters/${ID}`, { version, meta, data: 'sheet' }, token);
    const listed = async () => ((await call('GET', '/characters', undefined, token)).body.characters as object[])[0];
    await put(0);
    await call('DELETE', `/characters/${ID}`, { version: FIRST }, token);
    expect(await listed()).toMatchObject({ deleted: true, version: SECOND, meta: { updated } });
    expect(await db.rows('SELECT meta FROM characters')).toEqual([{ meta: JSON.stringify({ updated }) }]);
    // Changed on another device meanwhile: its copy goes over the mark, whole.
    expect((await put(SECOND)).body.version).toBe(THIRD);
    expect(await listed()).toMatchObject({ deleted: false, version: THIRD, meta });
    // An odd date isn't kept.
    await call('PUT', `/characters/${ID}`, { version: THIRD, meta: { updated: 'x'.repeat(1000) }, data: '' }, token);
    await call('DELETE', `/characters/${ID}`, { version: THIRD + 1 }, token);
    expect(await listed()).toMatchObject({ deleted: true, meta: {} });
  });

  it('empties the list entries of characters deleted before, and leaves the others', async () => {
    const token = await signIn(await addPlayer('Aria'), 'Laptop');
    await save(token, 0, 'sheet', 'old');
    await save(token, 0, 'sheet', 'here');
    await db.change("UPDATE characters SET deleted = 1, data = '' WHERE id = 'old'");
    await db.change('UPDATE schema_version SET version = 6');
    expect(await migrate(db)).toBe(LATEST);
    const { body } = await call('GET', '/characters', undefined, token);
    expect(body.characters).toHaveLength(2);
    expect(body.characters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'old', deleted: true, version: FIRST, meta: {} }),
        expect.objectContaining({ id: 'here', deleted: false, meta: { name: 'Paladin' } }),
      ]),
    );
  });

  it('keeps players apart, forgets devices, and signs everyone out with a new code', async () => {
    const aria = await signIn(await addPlayer('Aria'), 'Laptop');
    const bren = await signIn(await addPlayer('Bren'), 'Phone');
    await save(aria, 0, 'Aria’s');
    expect((await call('GET', '/characters', undefined, bren)).body.characters).toEqual([]);
    expect((await call('GET', `/characters/${ID}`, undefined, bren)).status).toBe(NOT_FOUND);
    expect((await save(bren, 0, 'Bren’s own, same id')).status).toBe(OK);

    const devices = await call('GET', '/devices', undefined, bren);
    expect(devices.body).toMatchObject({ player: 'Bren', devices: [{ name: 'Phone', current: true }] });
    const phone = (devices.body.devices as { id: number }[])[0]?.id;
    expect((await call('DELETE', `/devices/${phone}`, undefined, aria)).status).toBe(NOT_FOUND);
    expect((await call('DELETE', `/devices/${phone}`, undefined, bren)).status).toBe(NO_CONTENT);
    expect((await call('GET', '/devices', undefined, bren)).status).toBe(UNAUTHORIZED);

    const list = await admin({ password: ADMIN, action: 'list' });
    // Aria comes first: the list is sorted by name.
    const ariaId = between(list, 'name="newLink" value="', '"');
    const page = await admin({ password: ADMIN, newLink: ariaId });
    expect(page).toContain('Invite link for Aria');
    // Her devices stay signed in until the new link is used: a link sent but never opened locks nobody out.
    expect((await call('GET', '/characters', undefined, aria)).status).toBe(OK);
    // What the link is for, asked before it is used, uses nothing up.
    const link = between(page, '#/join/', '<');
    const preview = await call('POST', '/invite', { invite: link });
    expect(preview.status).toBe(OK);
    expect(preview.body.player).toBe('Aria');
    expect(preview.body.expires).toBeGreaterThan(now);
    expect(Array.isArray(preview.body.campaigns)).toBe(true);
    expect((await call('POST', '/invite', { invite: 'not-a-link' })).status).toBe(UNAUTHORIZED);
    const opened = await call('POST', '/join', { invite: link, device: 'New phone' });
    expect(opened.body.player).toBe('Aria');
    expect((await call('GET', '/characters', undefined, aria)).status).toBe(UNAUTHORIZED);
    expect((await call('GET', '/characters', undefined, opened.body.token as string)).body.characters).toHaveLength(1);
    expect((await call('POST', '/invite', { invite: link })).status).toBe(UNAUTHORIZED);
  });

  /** The code on the ticket of a page, or '' when the page shows none. */
  const codeOn = (page: string) => between(page, '<p class="url words">', '<');

  it('makes a code for a player whose link won’t open, and the link is off', async () => {
    const link = await invite('Aria');
    const id = between(await admin({ password: ADMIN, action: 'list' }), 'name="newCode" value="', '"');
    const page = await admin({ password: ADMIN, newCode: id });
    const code = codeOn(page);
    expect(code.split('-')).toHaveLength(CODE_WORDS);
    expect(page).toContain('Sync code for Aria');
    expect(page).toContain('Plays in Campaign<');
    expect(page).not.toContain('Invite open until');
    expect((await call('POST', '/join', { invite: link, device: 'Late' })).status).toBe(UNAUTHORIZED);
    const aria = await signIn(code, 'Laptop');
    expect((await call('GET', '/devices', undefined, aria)).body.player).toBe('Aria');
    expect(await admin({ password: ADMIN, action: 'list' })).not.toContain(code);
    // Somebody who isn't there (removed on another tab): the page, and no code.
    expect(codeOn(await admin({ password: ADMIN, newCode: '999' }))).toBe('');
  });

  it('asks before a new code signs devices out, and keeps the characters', async () => {
    const old = await addPlayer('Aria');
    const aria = await signIn(old, 'Laptop');
    await signIn(old, 'Phone');
    await save(aria, 0, 'Aria’s');
    const id = between(await admin({ password: ADMIN, action: 'list' }), 'name="newCode" value="', '"');

    const asked = await admin({ password: ADMIN, newCode: id });
    expect(asked).toContain('Make a new code for Aria?');
    expect(asked).toContain('Aria’s 2 devices are signed out right away');
    expect(codeOn(asked)).toBe('');
    expect((await call('GET', '/characters', undefined, aria)).status).toBe(OK);

    const code = codeOn(await admin({ password: ADMIN, newCodeConfirmed: id }));
    expect((await call('GET', '/characters', undefined, aria)).status).toBe(UNAUTHORIZED);
    expect((await call('POST', '/login', { code: old, device: 'Laptop' })).status).toBe(UNAUTHORIZED);
    const again = await signIn(code, 'Laptop');
    expect((await call('GET', '/characters', undefined, again)).body.characters).toHaveLength(1);
  });

  it.each(['a new code from the admin', 'a new invite link, opened'])(
    'signs a device in only for the code the player has now: %s comes between',
    async (which) => {
      const old = await addPlayer('Aria');
      const id = between(await admin({ password: ADMIN, action: 'list' }), 'name="newCode" value="', '"');
      const link = between(await admin({ password: ADMIN, newLink: id }), '#/join/', '<');
      let code = '';
      // The old code was checked and found right; before the device is added, the player gets another one.
      beforeTransaction = async () => {
        beforeTransaction = () => Promise.resolve();
        code = which.startsWith('a new code')
          ? codeOn(await admin({ password: ADMIN, newCodeConfirmed: id }))
          : ((await call('POST', '/join', { invite: link, device: 'Phone' })).body.code as string);
      };
      const late = await call('POST', '/login', { code: old, device: 'Laptop' });
      expect(late).toMatchObject({ status: UNAUTHORIZED, body: { error: 'wrong code' } });
      const devices = await db.rows<{ name: string }>('SELECT name FROM devices');
      expect(devices.map((device) => device.name)).toEqual(which.startsWith('a new code') ? [] : ['Phone']);
      await signIn(code, 'Laptop');
    },
  );

  it('lets the admin’s code win when the link opens at the same moment', async () => {
    const link = await invite('Aria');
    const id = between(await admin({ password: ADMIN, action: 'list' }), 'name="newCode" value="', '"');
    const [opened, page] = await Promise.all([
      call('POST', '/join', { invite: link, device: 'Phone' }),
      admin({ password: ADMIN, newCodeConfirmed: id }),
    ]);
    await signIn(codeOn(page), 'Laptop');
    if (opened.status === OK) {
      expect((await call('GET', '/devices', undefined, opened.body.token as string)).status).toBe(UNAUTHORIZED);
    } else expect(opened.status).toBe(UNAUTHORIZED);
  });

  it('removes a player only on the second press, with their devices and characters', async () => {
    const code = await addPlayer('Cato');
    const cato = (await call('POST', '/login', { code, device: 'Laptop' })).body.token as string;
    expect((await save(cato, 0, 'Cato’s')).status).toBe(OK);
    const id = between(await admin({ password: ADMIN, action: 'list' }), 'name="remove" value="', '"');

    const asked = await admin({ password: ADMIN, remove: id });
    expect(asked).toContain('Remove Cato?');
    expect(asked).toContain(`name="removeConfirmed" value="${id}"`);
    expect((await call('GET', '/characters', undefined, cato)).status).toBe(OK);

    const done = await admin({ password: ADMIN, removeConfirmed: id });
    expect(done).toContain('Cato was removed.');
    expect(done).toContain('No players in this group yet.');
    expect((await call('GET', '/characters', undefined, cato)).status).toBe(UNAUTHORIZED);
    const left = await db.rows<{ n: number }>('SELECT COUNT(*) AS n FROM characters');
    expect(Number(left[0]?.n)).toBe(0);
  });

  it('answers the app’s origin with CORS headers, and no other', async () => {
    const app = await call('GET', '/health', undefined, undefined, APP_ORIGIN);
    expect(app.headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
    expect(app.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    const other = await call('GET', '/health', undefined, undefined, 'https://example.com');
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
  });
});
