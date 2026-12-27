import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { de } from '../src/texts/de.ts';
import { en } from '../src/texts/en.ts';
import { adminPage, appUrlOf, langOf } from './admin.ts';
import { frontPage } from './front-page.ts';
import { errorCode, partsOf, service } from './app.ts';
import { databaseDebug, health } from './health.ts';
import { allowedOrigins, corsHeaders, OK } from './http.ts';

const NOW = new Date('2026-11-15T10:00:00.000Z');
const UPTIME = 12.4;
const ROUNDED = 12;
const BAD_REQUEST = 400;

describe('health', () => {
  it('says how it runs and whether it reaches the database', () => {
    expect(health({}, UPTIME, NOW, 'not configured')).toEqual({
      ok: true,
      service: 'mpmb-web-sync',
      runner: 'plain',
      uptime: ROUNDED,
      // Outside a bundle nothing is written in (server/build-info.ts).
      commit: '',
      built: '',
      database: 'not configured',
      time: NOW.toISOString(),
    });
    expect(health({}, UPTIME, NOW, 'connected').database).toBe('connected');
  });

  it('names the build that runs', () => {
    const build = { commit: 'a'.repeat(40), built: '2026-11-21T10:00:00.000Z' };
    expect(health({}, UPTIME, NOW, 'connected', undefined, undefined, build)).toMatchObject(build);
  });

  it('names why the database is unreachable by its code only', () => {
    const answer = health({}, UPTIME, NOW, 'unreachable', 'ECONNREFUSED');
    expect(answer).toMatchObject({ database: 'unreachable', databaseError: 'ECONNREFUSED' });
    expect(health({}, UPTIME, NOW, 'connected')).not.toHaveProperty('databaseError');
    const denied = Object.assign(new Error("Access denied for user 'mpmb'@'localhost'"), {
      code: 'ER_ACCESS_DENIED_ERROR',
    });
    expect(errorCode(denied)).toBe('ER_ACCESS_DENIED_ERROR');
    expect(errorCode(new Error('no code'))).toBe('unknown');
    expect(errorCode('text')).toBe('unknown');
  });

  it('sees Passenger, Plesk’s way of running Node', () => {
    expect(health({ PASSENGER_APP_ENV: 'production' }, UPTIME, NOW, 'connected').runner).toBe('passenger');
    expect(health({ IN_PASSENGER: '1' }, UPTIME, NOW, 'connected').runner).toBe('passenger');
  });
});

describe('database debugging (DB_DEBUG=1)', () => {
  it('shows MySQL’s message and the settings, but only the password’s length', () => {
    const env = { DB_HOST: '127.0.0.1', DB_NAME: 'k1_mpmb', DB_USER: 'k1_mpmb', DB_PASSWORD: ' secret-pw' };
    const denied = new Error("Access denied for user 'k1_mpmb'@'10.0.0.5' (using password: YES)");
    const debug = databaseDebug(env, denied);
    expect(debug).toEqual({
      message: denied.message,
      host: '127.0.0.1',
      name: 'k1_mpmb',
      user: 'k1_mpmb',
      passwordLength: env.DB_PASSWORD.length,
      passwordHasOuterSpaces: true,
    });
    expect(JSON.stringify(health(env, UPTIME, NOW, 'unreachable', 'ER_ACCESS_DENIED_ERROR', debug))).not.toContain(
      'secret',
    );
    expect(health(env, UPTIME, NOW, 'unreachable', 'ER_ACCESS_DENIED_ERROR')).not.toHaveProperty('databaseDebug');
  });

  it('shows, once connected, who the database sees the service as (the address to allow in Plesk)', () => {
    const debug = { connectedAs: 'k1_mpmb@203.0.113.7' };
    expect(health({}, UPTIME, NOW, 'connected', undefined, debug)).toMatchObject({
      database: 'connected',
      databaseDebug: debug,
    });
  });
});

describe('requests', () => {
  it.each([
    ['/health', ['health']],
    ['/api/health', ['health']],
    ['/api', []],
    ['/apis/x', ['apis', 'x']],
    ['/characters/abc/lease?x=1', ['characters', 'abc', 'lease']],
    ['/characters/a%20b', ['characters', 'a b']],
  ])('splits %j into %j', (url, parts) => {
    expect(partsOf(url)).toEqual(parts);
  });

  it('turns down a path it can’t read, without stopping the service', async () => {
    expect(() => partsOf('/characters/%E0')).toThrow('bad path');
    // An error thrown before the handler's try would reject handle(): Node then ends the whole process.
    const { handle } = service({}, null);
    const server = createServer((req, res) => {
      handle(req, res).catch((error: unknown) => res.destroy(error as Error));
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    try {
      const res = await fetch(`http://localhost:${(server.address() as AddressInfo).port}/characters/%`);
      expect(res.status).toBe(BAD_REQUEST);
      expect(await res.json()).toEqual({ error: 'bad path' });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('sends its own HTTPS-only header on every answer, errors too', async () => {
    // The main site's Strict-Transport-Security may leave out its subdomains.
    const { handle } = service({}, null);
    const server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    try {
      const base = `http://localhost:${(server.address() as AddressInfo).port}`;
      const answers = await Promise.all([fetch(`${base}/health`), fetch(`${base}/characters`), fetch(`${base}/admin`)]);
      answers.forEach((res) => expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000'));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("serves the admin page's fonts without a database, and nothing else under /admin/fonts", async () => {
    const { handle } = service({}, null);
    const server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    try {
      const base = `http://localhost:${(server.address() as AddressInfo).port}/admin/fonts`;
      const font = await fetch(`${base}/display.woff2`);
      expect(font.status).toBe(OK);
      expect(font.headers.get('content-type')).toBe('font/woff2');
      expect(font.headers.get('cache-control')).toContain('max-age=');
      // woff2 files start with "wOF2".
      expect(
        Buffer.from(await font.arrayBuffer())
          .subarray(0, 4)
          .toString(),
      ).toBe('wOF2');
      const missing = await Promise.all(
        ['/constructor.woff2', '/text-400', '/../package.json'].map((path) => fetch(`${base}${path}`)),
      );
      missing.forEach((res) => expect(res.status).not.toBe(OK));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('allow the origins in ALLOWED_ORIGINS, nothing else', () => {
    const allowed = allowedOrigins({ ALLOWED_ORIGINS: 'https://app.example.org, http://localhost:5173, ' });
    expect(corsHeaders('https://app.example.org', allowed)['Access-Control-Allow-Origin']).toBe(
      'https://app.example.org',
    );
    expect(corsHeaders('http://localhost:5173', allowed)['Access-Control-Allow-Origin']).toBe('http://localhost:5173');
    expect(corsHeaders('https://example.com', allowed)).toEqual({ Vary: 'Origin' });
    expect(corsHeaders(undefined, allowed)).toEqual({ Vary: 'Origin' });
  });

  it('allow no origin at all without ALLOWED_ORIGINS', () => {
    const allowed = allowedOrigins({});
    expect(allowed.size).toBe(0);
    expect(corsHeaders('https://remph.de', allowed)).toEqual({ Vary: 'Origin' });
  });
});

describe('the front page', () => {
  it('leads to the app, in the browser’s language, and stays out of search engines', () => {
    const page = frontPage('en', 'https://example.org/mpmb');
    expect(page).toContain('<a class="toApp" href="https://example.org/mpmb/">Open MPMB Web</a>');
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).not.toContain('<form');
    expect(frontPage('de', 'https://example.org/mpmb/')).toContain('MPMB Web öffnen');
  });

  it('leaves the seat at the head free without a usable APP_URL', () => {
    for (const url of [undefined, '', 'example.org/mpmb', 'javascript:alert(1)']) {
      const page = frontPage('en', url);
      expect(page).not.toContain('<a class="toApp"');
      expect(page).toContain('toApp free');
    }
  });

  it('answers at / without a database, and only when read', async () => {
    const { handle } = service({ APP_URL: 'https://example.org/mpmb/' }, null);
    const server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((done) => server.listen(0, done));
    try {
      const base = `http://localhost:${(server.address() as AddressInfo).port}`;
      const page = await fetch(base, { headers: { 'Accept-Language': 'de-DE,de;q=0.9' } });
      expect(page.status).toBe(OK);
      expect(page.headers.get('content-type')).toContain('text/html');
      expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(await page.text()).toContain('href="https://example.org/mpmb/"');
      expect((await fetch(base, { method: 'HEAD' })).status).toBe(OK);
      expect((await fetch(base, { method: 'POST' })).status).not.toBe(OK);
      expect((await fetch(`${base}/nothing`)).status).not.toBe(OK);
      expect(page.headers.get('content-security-policy')).toContain("img-src 'self'");
      const pictures = { light: 'remph-logo-for-light.svg', dark: 'logo-for-dark.svg' };
      for (const [name, file] of Object.entries(pictures)) {
        const picture = await fetch(`${base}/logo/${name}.svg`);
        expect(picture.headers.get('content-type')).toBe('image/svg+xml');
        expect(await picture.text()).toBe(readFileSync(`src/logo/${file}`, 'utf8'));
      }
      expect((await fetch(`${base}/logo/constructor.svg`)).status).not.toBe(OK);
    } finally {
      await new Promise((done) => server.close(done));
    }
  });
});

describe('the admin page', () => {
  it('speaks German to a German browser', () => {
    expect(langOf('de-DE,de;q=0.9,en;q=0.8')).toBe('de');
    expect(langOf('en-GB,de;q=0.5')).toBe('en');
    expect(langOf(undefined)).toBe('en');
    expect(adminPage('de')).toContain('Admin-Passwort');
  });

  it('names the build that runs, linked to its source unless it was built from changed files', () => {
    const commit = '0123456789abcdef0123456789abcdef01234567';
    const built = '2026-11-21T10:00:00.000Z';
    const page = adminPage('en', {}, { commit, built });
    expect(page).toContain(`<a href="https://github.com/Remph/mpmb-web/tree/${commit}">0123456</a>`);
    expect(page).toContain('21/11/2026, 10:00:00 UTC');
    const changed = adminPage('de', {}, { commit: `${commit}-modified`, built });
    expect(changed).toContain('Stand des Dienstes: 0123456-modified');
    expect(changed).not.toContain('<a href');
    expect(adminPage('en', {}, { commit: '', built: '' })).toContain('Service build: unknown');
  });

  it('shows names as text, never as markup', () => {
    const bob = { id: 1, name: '<b>Bob</b>', devices: 0, characters: 0, last_seen: null };
    const campaign = { id: 1, name: '<i>Ash</i>', gm: 1, players: [1], items: 0, copper: 0 };
    const page = adminPage('en', {
      groups: [{ id: 1, name: '<u>Thursday</u>', campaigns: [campaign], players: [bob] }],
      link: { name: '<b>Bob</b>', url: 'https://example.org/#/join/"x', expires: 0 },
      password: '"><script>',
    });
    expect(page).toContain('&lt;b&gt;Bob&lt;/b&gt;');
    expect(page).not.toContain('<b>Bob');
    expect(page).not.toContain('<i>Ash');
    expect(page).not.toContain('<u>Thursday');
    expect(page).not.toContain('join/"x');
    expect(page).not.toContain('"><script>');
  });

  it('asks "Remove?" in a form of its own, so Enter in the name box never removes a player', () => {
    const cato = { id: 1, name: 'Cato', devices: 1, characters: 1, last_seen: null };
    const page = adminPage('en', {
      groups: [{ id: 1, name: 'Group', campaigns: [], players: [cato] }],
      removing: { kind: 'player', id: cato.id, name: cato.name },
      password: 'pw"',
    });
    const forms = page.split('<form').slice(1);
    const ask = forms.find((f) => f.includes('removeConfirmed'));
    const main = forms.find((f) => f.includes('name="playerName-1"'));
    expect(ask).toBeDefined();
    expect(ask).toContain('type="hidden" name="password" value="pw&quot;"');
    // Enter in a text box presses its form's first button: in the main form that must not be the removal.
    expect(main).not.toContain('removeConfirmed');
    // ... and its first button (in the bar, tied to the form by form="main", ahead of it) only shows the page again.
    const first = page.match(/<button[^>]*form="main"[^>]*>/);
    expect(first?.[0]).toContain('value="list"');
    expect(first?.index).toBeLessThan(page.indexOf('id="main"'));
    expect(page.slice(0, first?.index)).not.toContain('<button');
  });

  it('asks before a new code in a form of its own too, and says how many devices it signs out', () => {
    const page = (devices: number, lang: 'de' | 'en' = 'en') =>
      adminPage(lang, {
        groups: [{ id: 1, name: 'Group', campaigns: [], players: [] }],
        recoding: { id: 4, name: '<b>Cato</b>', devices },
        password: 'pw',
      });
    const forms = page(1).split('<form').slice(1);
    expect(forms.find((f) => f.includes('newCodeConfirmed'))).toContain('type="hidden" name="password" value="pw"');
    expect(forms.find((f) => f.includes('id="main"'))).not.toContain('newCodeConfirmed');
    expect(page(1)).toContain('&lt;b&gt;Cato&lt;/b&gt;’s device is signed out');
    expect(page(3)).toContain('’s 3 devices are signed out');
    expect(page(1, 'de')).toContain('Das Gerät von &lt;b&gt;Cato&lt;/b&gt; wird sofort abgemeldet');
    expect(page(3, 'de')).toContain('Die 3 Geräte von &lt;b&gt;Cato&lt;/b&gt; werden sofort abgemeldet');
  });

  it('shows a new code with the way to type it, by the name the app’s button really has', () => {
    const view = {
      groups: [{ id: 1, name: 'Group', campaigns: [], players: [] }],
      code: { name: '<b>Cato</b>', code: 'orbit-hazard-melt-ripple', campaigns: ['<i>Ash</i>', 'Elm'] },
      password: 'pw',
    };
    const page = adminPage('en', view);
    expect(page).toContain('orbit-hazard-melt-ripple');
    expect(page).toContain('Plays in &lt;i&gt;Ash&lt;/i&gt;, Elm');
    expect(page).toContain(`“${en.syncConnect}”`);
    expect(adminPage('de', view)).toContain(`„${de.syncConnect}“`);
    expect(page).not.toContain('<b>Cato');
    // In no campaign yet: nothing about one.
    expect(adminPage('en', { ...view, code: { ...view.code, campaigns: [] } })).not.toContain('Plays in ');
  });

  it('shows the sign-in page until the password was right, and the groups after', () => {
    const sign = adminPage('en', { message: 'Wrong password.' });
    expect(sign).toContain('Wrong password.');
    expect(sign).toContain('name="password"');
    expect(sign).not.toContain('id="main"');
    const page = adminPage('en', { groups: [{ id: 1, name: 'Group', campaigns: [], players: [] }], password: 'pw' });
    expect(page).toContain('type="hidden" name="password" value="pw"');
    expect(page).toContain('No players in this group yet.');
  });

  const player = (id: number, name: string) => ({ id, name, devices: 1, characters: 1, last_seen: null });
  const table = (id: number, name: string, gm: number | null, players: number[]) => {
    return { id, name, gm, players, items: 3, copper: 127650 };
  };

  it('seats only who plays in a campaign, the game master at its head', () => {
    const page = adminPage('de', {
      groups: [
        {
          id: 1,
          name: 'G',
          campaigns: [table(7, 'Ash', 1, [1, 2])],
          players: [player(1, 'Ada'), player(2, 'Bo'), player(3, 'Cy')],
        },
      ],
      password: 'pw',
    });
    const board = page.slice(page.indexOf('class="board"'), page.indexOf('id="who-7"'));
    expect(board).toContain('<option value="1" selected>Ada</option>');
    expect(board).toContain('aria-label="Bo, ändern, wer spielt"');
    expect(board).not.toContain('aria-label="Cy');
    // The window offers everyone but the game master, ticked when they play.
    const who = page.slice(page.indexOf('id="who-7"'), page.indexOf('<footer>'));
    expect(who).not.toContain('value="1"');
    expect(who).toContain('name="players-7" value="2" checked');
    expect(who).toMatch(/name="players-7" value="3">/);
    expect(page).toContain('1.276,5 GM');
    expect(page).toContain('Spielleitung: Ada · 1 am Tisch');
    // A single group: nobody "from other groups".
    expect(page).not.toContain('Aus anderen Gruppen');
  });

  it('offers players of other groups too, as players and as game master', () => {
    const page = adminPage('en', {
      groups: [
        { id: 1, name: 'Thursday', campaigns: [table(7, 'Ash', null, [4])], players: [player(1, 'Ada')] },
        { id: 2, name: 'Office', campaigns: [], players: [player(4, 'Dee')] },
      ],
      password: 'pw',
    });
    expect(page).toContain('aria-label="Dee, change who plays"');
    expect(page).toContain('<optgroup label="From other groups"><option value="4">Dee</option></optgroup>');
    const who = page.slice(page.indexOf('id="who-7"'), page.indexOf('<footer>'));
    expect(who.indexOf('Ada')).toBeLessThan(who.indexOf('From other groups'));
    expect(who.indexOf('From other groups')).toBeLessThan(who.indexOf('Dee'));
  });

  it('says in a player’s row which campaigns they lead or play in, in every group, and what they wait for', () => {
    const now = Date.UTC(2026, 11, 23);
    const page = adminPage('en', {
      groups: [
        {
          id: 1,
          name: 'Thursday',
          // Ada leads Ash and still has a seat there: she leads it, and is not in it twice.
          campaigns: [table(7, 'Ash', 1, [1, 2])],
          players: [
            { ...player(1, 'Ada'), last_seen: now },
            { ...player(2, 'Bo'), devices: 0, characters: 0, invite: now },
            { ...player(3, 'Cy'), devices: 0, characters: 0 },
          ],
        },
        { id: 2, name: 'Office', campaigns: [table(8, 'Elm', 4, [1])], players: [player(4, 'Dee')] },
      ],
      password: 'pw',
    });
    const roster = page.slice(page.indexOf('Players in Thursday'), page.indexOf('name="playerName-1"'));
    const [, ada = '', bo = '', cy = ''] = roster.split('<li');
    expect(ada.match(/<div class="in">.*<\/div>/)?.[0]).toBe(
      '<div class="in"><span class="sr">Campaigns:</span><span><small>leads</small> Ash</span><span class="sr">,</span> <span>Elm</span></div>',
    );
    expect(ada).toContain('seen 23 Dec');
    expect(ada).toContain('1 device · 1 character');
    expect(bo).toContain('class="waits"');
    expect(bo).toContain('Invite open until 23 Dec');
    expect(bo).not.toContain('0 devices');
    expect(bo).not.toContain('No device signed in');
    expect(cy).toContain('No device signed in');
    expect(cy).toContain('In no campaign');
    expect(cy).toContain('aria-label="Remove Cy"');
  });

  it('keeps "seen" for somebody whose new link is still open: their devices stay signed in until it is used', () => {
    const day = 86_400_000;
    const now = Date.UTC(2026, 11, 23);
    const ada = { ...player(1, 'Ada'), last_seen: now, invite: now + 7 * day };
    const page = adminPage('en', { groups: [{ id: 1, name: 'G', campaigns: [], players: [ada] }], password: 'pw' });
    expect(page).toContain('<small class="num">Invite open until 30 Dec</small><small class="num">seen 23 Dec</small>');
  });

  it('ticks a new player’s campaign only when the group has a single one', () => {
    const page = (campaigns: ReturnType<typeof table>[]) =>
      adminPage('en', { groups: [{ id: 1, name: 'G', campaigns, players: [] }], password: 'pw' });
    expect(page([table(7, 'Ash', null, [])])).toContain('name="join-1" value="7" checked');
    expect(page([table(7, 'Ash', null, []), table(8, 'Elm', null, [])])).not.toMatch(/name="join-1"[^>]*checked/);
  });

  it('makes invite links only to an http(s) app address', () => {
    expect(appUrlOf('https://remph.de/mpmb')).toBe('https://remph.de/mpmb/');
    expect(appUrlOf(' https://example.org/ ')).toBe('https://example.org/');
    expect(appUrlOf('remph.de/mpmb')).toBeNull();
    expect(appUrlOf('https://example.org/#/x')).toBeNull();
    expect(appUrlOf(undefined)).toBeNull();
  });
});
