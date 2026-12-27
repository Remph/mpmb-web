// MPMB Web's sync service. Plain node:http, no framework; esbuild bundles it with its two libraries
// (mysql2, the code word list) into one file, so the webspace needs no npm install (server/README.md).
//
// The routes, all JSON except the front page and the admin page:
//   GET    /health                    how the service runs; no login
//   POST   /login                     {code, device} -> {token, player, device}
//   POST   /invite                    {invite} -> {player, expires, campaigns}: what a link is for; no login
//   POST   /join                      {invite, device} -> {code, token, player, device, campaigns}; no login
//   GET    /campaigns                 where the player plays or leads, with each campaign's players; for its game master
//                                     also the characters: their names and who plays them
//   GET    /devices                   the player's devices
//   DELETE /devices/:id               forget a device
//   GET    /characters                the player's characters, without their data
//   GET    /characters/:id            one character with its data
//   PUT    /characters/:id            {version, meta, data} -> {version, updated}; 409 newer version, 423 held
//   DELETE /characters/:id            {version} -> {version, updated}
//   POST   /characters/:id/lease      {takeOver?} -> {since, until}; 423 when another device holds it
//   DELETE /characters/:id/lease      let go
//   GET    /lager?campaign=c&since=n  campaign c's Lager; only {version} when it is still at n
//   POST   /lager                     {campaign, ops: [...], request?} -> the Lager after them (a request id counts once)
//   GET    /news?lager=c              /offers and /turns in one, and the version campaign c's Lager is at
//   GET    /offers                    running hand-outs of the player's campaigns (and those ended in the last hour)
//   POST   /offers                    {campaign, name, rarity?, note?, to?, request?} the game master offers an item
//   POST   /offers/:id/answer         {want} Want or Pass;  POST /offers/:id/roll  a roll-off's d20
//   POST   /offers/:id/decide         {winner} | {roll} | {lager} | {cancel}, the game master
//   POST   /offers/:id/taken          {place, name?} the winner put it into a character, the Lager lists it there
//   GET    /turns                     where the player has the turn or is next, in the game master's fights
//   PUT    /turns/:campaign           {round, now, nowName, next, nextName} the game master, after each turn
//   DELETE /turns/:campaign           the fight ended
//   GET    /                          the front page: what this is, and the way to the app
//   GET    /logo/:name.svg            the logo in the front page's credits
//   GET    /admin, POST /admin        the admin page (groups, campaigns, players and their invite links)
//   GET    /admin/fonts/:name.woff2   the letters of both pages
// Without a campaign, /lager means the player's oldest campaign (apps from before campaigns).
// Everything but /, /logo, /health, /login, /invite, /join and /admin needs "Authorization: Bearer <token>".
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ADMIN_HEADERS, adminPage, adminPost, langOf, noDatabaseView } from './admin.ts';
import { adminFont } from './admin-fonts.ts';
import { FRONT_HEADERS, frontPage } from './front-page.ts';
import { forgetOldTries } from './attempts.ts';
import { campaignFor, campaignParam, campaignsWithCast, invitePreview, join } from './campaigns.ts';
import { endTurns, myTurns, sendTurn } from './turns.ts';
import { news } from './news.ts';
import { answerOffer, decideOffer, forgetEndedOffers, listOffers, makeOffer, rollOffer, takeOffer } from './offers.ts';
import { connect, migrate, type Db } from './db.ts';
import { logo } from './logo.ts';
import { changeLager, forgetOldRequests, readLager, sinceOf } from './lager.ts';
import { databaseDebug, health, type ConnectedDebug, type DatabaseDebug, type DatabaseState } from './health.ts';
import {
  addressOf,
  allowedOrigins,
  BAD_REQUEST,
  bearer,
  behindProxyOf,
  corsHeaders,
  NO_CONTENT,
  NOT_FOUND,
  OK,
  PAYLOAD_TOO_LARGE,
  readJson,
  readText,
  Refusal,
  sendFile,
  sendHtml,
  sendJson,
  SERVER_ERROR,
  UNAVAILABLE,
} from './http.ts';
import {
  characterId,
  deleteCharacter,
  deviceOf,
  devices,
  forgetDevice,
  getCharacter,
  holdCharacter,
  listCharacters,
  login,
  releaseCharacter,
  saveCharacter,
  type Context,
  type Device,
} from './sync.ts';

/** Passenger hands the port in; by hand it is this one (`node dist/app.cjs`, then open localhost:3000/health). */
const DEFAULT_PORT = 3000;
const MS_PER_HOUR = 3_600_000;
/** What no longer counts is deleted with a request at most this often (maybeForget). */
export const SWEEP_EVERY_MS = MS_PER_HOUR;
/** The largest body: a character with a portrait is a few megabytes; MySQL's default packet limit is 16 MB. */
const MIB = 1_048_576;
const BODY_MIB = 12;
const BODY_LIMIT = BODY_MIB * MIB;
/** A /login body is a code and a device name. */
const FORM_LIMIT = 4096;
/** The admin form sends every name on the page and a tick for each player at each table. */
const ADMIN_FORM_LIMIT = 16_384;

const FONT_SUFFIX = '.woff2';
const LOGO_SUFFIX = '.svg';
/** Paths may start with /api, in case the service ends up mounted under it. */
const PREFIX = '/api';

type Env = Readonly<Record<string, string | undefined>>;

export interface Service {
  handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  /** Resolves once the tables are up to date (rejects when the database can't be reached). */
  ready: () => Promise<void>;
}

/** A driver error's code ("ECONNREFUSED", "ER_ACCESS_DENIED_ERROR"), or "unknown": never its message. */
export function errorCode(error: unknown): string {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : 'unknown';
}

/** One value from the request's query ("?campaign=3"), or null. */
function queryOf(url: string | undefined, name: string): string | null {
  try {
    return new URL(url ?? '/', 'http://localhost').searchParams.get(name);
  } catch {
    return null;
  }
}

/**
 * The path's parts without the optional /api: "/api/characters/abc/lease" -> ["characters", "abc", "lease"]. A path
 * it can't read ("/characters/%", an absolute URL with a broken host) is a bad request, not an error that escapes.
 */
export function partsOf(url: string | undefined): string[] {
  try {
    const path = new URL(url ?? '/', 'http://localhost').pathname;
    const rest = path === PREFIX || path.startsWith(`${PREFIX}/`) ? path.slice(PREFIX.length) : path;
    return rest.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new Refusal(BAD_REQUEST, 'bad path');
  }
}

/** The hand-out routes (offers.ts). */
function offerRoute(
  context: Context,
  device: Device,
  method: string,
  id: string | undefined,
  sub: string | undefined,
  body: Record<string, unknown>,
): Promise<unknown> {
  if (id === undefined && method === 'GET') return listOffers(context, device);
  if (id === undefined && method === 'POST') return makeOffer(context, device, body);
  const routes: Record<string, () => Promise<unknown>> = {
    answer: () => answerOffer(context, device, id, body),
    roll: () => rollOffer(context, device, id),
    decide: () => decideOffer(context, device, id, body),
    taken: () => takeOffer(context, device, id, body),
  };
  const route = method === 'POST' && sub !== undefined && Object.hasOwn(routes, sub) ? routes[sub] : undefined;
  if (!route) throw new Refusal(NOT_FOUND, 'not found');
  return route();
}

/** One request that needs a signed-in device, routed by method and path. Returns the answer's body. */
async function signedIn(context: Context, device: Device, req: IncomingMessage, parts: string[]): Promise<unknown> {
  const [what, id, sub, ...more] = parts;
  const method = req.method ?? 'GET';
  if (more.length) throw new Refusal(NOT_FOUND, 'not found');
  const body = method === 'PUT' || method === 'POST' || method === 'DELETE' ? await readJson(req, BODY_LIMIT) : {};
  if (what === 'devices' && id === undefined && method === 'GET') return devices(context, device);
  if (what === 'devices' && id !== undefined && sub === undefined && method === 'DELETE') {
    const number = Number(id);
    if (!Number.isSafeInteger(number)) throw new Refusal(BAD_REQUEST, 'bad id');
    return forgetDevice(context, device, number);
  }
  if (what === 'campaigns' && id === undefined && method === 'GET') return campaignsWithCast(context, device);
  if (what === 'lager' && id === undefined && method === 'GET') {
    const campaign = await campaignFor(context, device, campaignParam(queryOf(req.url, 'campaign')));
    return readLager(context, campaign, sinceOf(req.url));
  }
  if (what === 'lager' && id === undefined && method === 'POST') {
    const campaign = await campaignFor(context, device, campaignParam(body.campaign));
    return changeLager(context, device, campaign, body);
  }
  if (what === 'news' && id === undefined && method === 'GET') return news(context, device, queryOf(req.url, 'lager'));
  if (what === 'offers') return offerRoute(context, device, method, id, sub, body);
  if (what === 'turns' && sub === undefined) {
    if (id === undefined && method === 'GET') return myTurns(context, device);
    if (id !== undefined && method === 'PUT') return sendTurn(context, device, id, body);
    if (id !== undefined && method === 'DELETE') return endTurns(context, device, id);
  }
  if (what !== 'characters') throw new Refusal(NOT_FOUND, 'not found');
  if (id === undefined && method === 'GET') return listCharacters(context, device);
  const character = characterId(id ?? '');
  const routes: Record<string, () => Promise<unknown>> = {
    'GET ': () => getCharacter(context, device, character),
    'PUT ': () => saveCharacter(context, device, character, body),
    'DELETE ': () => deleteCharacter(context, device, character, body),
    'POST lease': () => holdCharacter(context, device, character, body),
    'DELETE lease': () => releaseCharacter(context, device, character),
  };
  const route = routes[`${method} ${sub ?? ''}`];
  if (!route) throw new Refusal(NOT_FOUND, 'not found');
  return route();
}

export function service(env: Env, db: Db | null, clock: () => number = Date.now): Service {
  const origins = allowedOrigins(env);
  const behindProxy = behindProxyOf(env);
  // The tables are brought up to date once; after a failure (database down), the next request tries again.
  let migrated: Promise<void> | null = null;
  const ready = (): Promise<void> => {
    if (!db) return Promise.reject(new Refusal(UNAVAILABLE, 'no database'));
    const database = db;
    migrated ??= (async () => {
      try {
        await migrate(database);
      } catch (error) {
        migrated = null;
        throw error;
      }
    })();
    return migrated;
  };

  // When what no longer counts was last deleted (old wrong tries, ended hand-outs, the Lager's old request ids): with
  // a request, at most once an hour, so the webspace needs no cron job. Passenger may run more than one process; each
  // sweeps on its own, which is harmless.
  let swept = Number.NEGATIVE_INFINITY;
  async function maybeForget(database: Db, now: number): Promise<void> {
    if (now - swept < SWEEP_EVERY_MS) return;
    swept = now;
    try {
      await forgetOldTries(database, now);
      await forgetEndedOffers(database, now);
      await forgetOldRequests(database);
    } catch (error) {
      // The request goes on; the next hour tries again.
      console.error(error);
    }
  }

  /** The database's state, and the error code when it can't be reached (logged in full for Plesk's log). */
  async function databaseState(): Promise<{
    state: DatabaseState;
    error?: string;
    debug?: DatabaseDebug | ConnectedDebug;
  }> {
    if (!db) return { state: 'not configured' };
    try {
      await ready();
      if (env.DB_DEBUG !== '1') {
        await db.rows('SELECT 1');
        return { state: 'connected' };
      }
      const [row] = await db.rows<{ seen: string }>('SELECT USER() AS seen');
      return { state: 'connected', debug: { connectedAs: row?.seen ?? '' } };
    } catch (error) {
      console.error(error);
      const debug = env.DB_DEBUG === '1' ? databaseDebug(env, error) : undefined;
      return { state: 'unreachable', error: errorCode(error), debug };
    }
  }

  async function admin(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const lang = langOf(req.headers['accept-language']);
    if (req.method !== 'POST') return sendHtml(res, OK, adminPage(lang), ADMIN_HEADERS);
    const form = new URLSearchParams(await readText(req, ADMIN_FORM_LIMIT));
    if (!db) return sendHtml(res, OK, adminPage(lang, noDatabaseView(lang)), ADMIN_HEADERS);
    await ready();
    await maybeForget(db, clock());
    const context = { db, now: clock() };
    const view = await adminPost(
      context,
      form,
      addressOf(req, behindProxy),
      env.ADMIN_PASSWORD ?? '',
      lang,
      env.APP_URL,
    );
    return sendHtml(res, OK, adminPage(lang, view), ADMIN_HEADERS);
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const cors = corsHeaders(req.headers.origin, origins);
    // Everything that can throw stays inside the try: start() doesn't wait for handle(), so an error that escaped
    // it would be an unhandled rejection, which ends the whole process (until Passenger starts it again).
    try {
      const parts = partsOf(req.url);
      if (req.method === 'OPTIONS') return sendJson(res, NO_CONTENT, undefined, cors);
      if (!parts.length && (req.method === 'GET' || req.method === 'HEAD')) {
        const page = frontPage(langOf(req.headers['accept-language']), env.APP_URL);
        return sendHtml(res, OK, page, FRONT_HEADERS);
      }
      if (parts[0] === 'logo' && parts.length === 2 && req.method === 'GET') {
        const file = parts[1] ?? '';
        const picture = file.endsWith(LOGO_SUFFIX) ? logo(file.slice(0, -LOGO_SUFFIX.length)) : null;
        if (!picture) throw new Refusal(NOT_FOUND, 'not found');
        return sendFile(res, picture, 'image/svg+xml');
      }
      if (parts[0] === 'health' && parts.length === 1) {
        const { state, error, debug } = await databaseState();
        return sendJson(res, OK, health(env, process.uptime(), new Date(clock()), state, error, debug), cors);
      }
      if (parts[0] === 'admin' && parts.length === 1) return await admin(req, res);
      if (parts[0] === 'admin' && parts[1] === 'fonts' && parts.length === 3 && req.method === 'GET') {
        const file = parts[2] ?? '';
        const font = file.endsWith(FONT_SUFFIX) ? adminFont(file.slice(0, -FONT_SUFFIX.length)) : null;
        if (!font) throw new Refusal(NOT_FOUND, 'not found');
        return sendFile(res, font, 'font/woff2');
      }
      await ready();
      // `ready` rejects without a database, so it is there from here on.
      const context: Context = { db: db as Db, now: clock() };
      await maybeForget(context.db, context.now);
      if (parts[0] === 'login' && parts.length === 1 && req.method === 'POST') {
        // Anyone may call /login, so it reads no more than a sign-in needs.
        const body = await readJson(req, FORM_LIMIT);
        return sendJson(res, OK, await login(context, body, addressOf(req, behindProxy)), cors);
      }
      if (parts[0] === 'invite' && parts.length === 1 && req.method === 'POST') {
        // Anyone may ask what an invite link is for; the link itself is the secret.
        const body = await readJson(req, FORM_LIMIT);
        return sendJson(res, OK, await invitePreview(context, body, addressOf(req, behindProxy)), cors);
      }
      if (parts[0] === 'join' && parts.length === 1 && req.method === 'POST') {
        // Anyone may call /join too: an invite link and a device name.
        const body = await readJson(req, FORM_LIMIT);
        return sendJson(res, OK, await join(context, body, addressOf(req, behindProxy)), cors);
      }
      const device = await deviceOf(context, bearer(req));
      const answer = await signedIn(context, device, req, parts);
      return answer === undefined ? sendJson(res, NO_CONTENT, undefined, cors) : sendJson(res, OK, answer, cors);
    } catch (error) {
      if (error instanceof Refusal) {
        // A body over the limit was left unread (http.ts readText): close the connection after the answer.
        const close: Record<string, string> = error.status === PAYLOAD_TOO_LARGE ? { Connection: 'close' } : {};
        return sendJson(res, error.status, { error: error.reason, ...error.details }, { ...cors, ...close });
      }
      // Passenger writes this into the app's log, which Plesk shows on the Node.js page.
      console.error(error);
      return sendJson(res, SERVER_ERROR, { error: 'server error' }, cors);
    }
  }

  return { handle, ready };
}

/** Starts the service (main.ts, the bundle's entry); a test imports `service` without starting anything. */
export function start(env: Env = process.env): void {
  const { handle } = service(env, connect(env));
  // handle() answers every error itself; this is the last guard, so a slip there can't end the process.
  createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      console.error(error);
      res.destroy();
    });
  }).listen(Number(env.PORT) || DEFAULT_PORT);
}
