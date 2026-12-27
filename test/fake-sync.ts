// A stand-in for the sync service (server/sync.ts) in memory, for the app's tests: the same routes, answers and
// refusals (401, 404, 409, 423, 429), without MySQL. The unit tests call it through `fetcher`, the browser tests
// (e2e/sync.spec.ts) through Playwright's request routing. server/sync.test.ts tests the real service; when the two
// disagree, the real one is right and this one gets fixed. The Lager changes by the app's own applyOps, which
// test/sync-real.test.ts checks against the real service. Campaigns (server/campaigns.ts) are set by the tests with
// addCampaign and addInvite; a fake with none keeps one Lager that every player shares, as the service did before
// campaigns.
import { applyOps, EMPTY_LAGER, LAGER_LIMITS, noteBytes, NOTES_FULL, type Lager, type Op } from '../src/lager/lager.ts';
import { FIRST_CAMPAIGN } from '../src/news/protocol.ts';
import { FakeOffers } from './fake-offers.ts';
import { FakeTurns } from './fake-turns.ts';

const LEASE_MS = 120_000;
/** An invite link runs out after seven days (server/campaigns.ts INVITE_DAYS). */
const INVITE_MS = 7 * 24 * 3_600_000;
const MAX_TRIES = 10;
/** The service's answers (server/http.ts). */
const OK = 200;
const NO_CONTENT = 204;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const MEGABYTE = 1024 * 1024;
const NOT_FOUND = 404;
const CONFLICT = 409;
const LOCKED = 423;
const TOO_MANY = 429;
/** A Sunday evening at the table, 18:00 UTC. */
const START = Date.parse('2026-11-15T18:00:00Z');
/** A token's random part: base 36 digits after "0.". */
const BASE36 = 36;
const AFTER_POINT = 2;

/**
 * A request's token: "Bearer token-2-abc" gives "token-2-abc"; "Basic xyz" gives nothing.
 * Try it: https://regex101.com/?regex=%5EBearer%20(.%2B)%24&testString=Bearer%20token-2-abc
 */
const BEARER = /^Bearer (.+)$/;
/**
 * The code as the service compares it (server/codes.ts normalCode): words split by spaces or dashes, so
 * "orbit hazard-melt  ripple" matches "orbit-hazard-melt-ripple". Try it:
 * https://regex101.com/?regex=%5B%5Cs-%5D%2B&testString=orbit%20hazard-melt%20%20ripple
 */
const WORD_GAPS = /[\s-]+/;
/**
 * "Forget a device": "/devices/7" gives 7; "/devices/me" doesn't match.
 * Try it: https://regex101.com/?regex=%5E%5C%2Fdevices%5C%2F(%5Cd%2B)%24&testString=%2Fdevices%2F7
 */
const DEVICE_PATH = /^\/devices\/(\d+)$/;
/**
 * One character, or its lease: "/characters/1b4e-28ba" and "/characters/1b4e-28ba/lease" match, "/characters/a b"
 * doesn't. Try it: https://regex101.com/?regex=%5E%5C%2Fcharacters%5C%2F(%5BA-Za-z0-9-%5D%2B)(%5C%2Flease)%3F%24&testString=%2Fcharacters%2F1b4e-28ba%2Flease
 */
const CHARACTER_PATH = /^\/characters\/([A-Za-z0-9-]+)(\/lease)?$/;
/**
 * A campaign id in a query, as server/campaigns.ts campaignParam takes it: "3" passes, "-1", "1e3" and "3 " don't.
 * Try it: https://regex101.com/?regex=%5E%5Cd%7B1%2C9%7D%24&testString=3
 */
const CAMPAIGN_ID = /^\d{1,9}$/;

interface FakeLease {
  device: number;
  since: number;
  until: number;
}

interface FakeCharacter {
  id: string;
  version: number;
  deleted: boolean;
  meta: unknown;
  data: string;
  updated: number;
  device: number;
  lease: FakeLease | null;
}

interface FakeDevice {
  id: number;
  player: number;
  name: string;
  token: string;
  created: number;
  lastSeen: number;
}

/** A campaign as the tests set it: its game master and players by player id. */
export interface FakeCampaign {
  id: number;
  name: string;
  group: string;
  gm: number | null;
  players: number[];
  lager: Lager;
}

export interface FakeAnswer {
  status: number;
  body: unknown;
}

const answer = (status: number, body: unknown = null): FakeAnswer => ({ status, body });
const refuse = (status: number, error: string, extra: object = {}): FakeAnswer => answer(status, { error, ...extra });

export class FakeSync {
  /** The time the service sees (ms); tests move it on. */
  now = START;
  readonly players: { id: number; name: string; code: string }[] = [];
  readonly devices: FakeDevice[] = [];
  /**
   * Caps per player, as server/sync.ts CAPS; none unless a test sets them. `megabytes` counts the saves' bytes like the
   * service (in megabytes of 1,048,576).
   */
  caps = { characters: Infinity, devices: Infinity, megabytes: Infinity };
  /** By player, then character id. */
  readonly characters = new Map<number, Map<string, FakeCharacter>>();
  /** Every request, for tests that count them ("PUT /characters/abc"). */
  readonly log: string[] = [];
  /** False: a service from before it named a campaign's characters to its game master. */
  namesCharacters = true;
  /** While true, every request fails as if the network were down. */
  offline = false;
  /**
   * While true (or for the requests it says yes to, "GET /lager"), a request gets no answer at all, as on a line that
   * loses packets: it hangs until `answerHanging`, `loseHanging`, or the app gives up on it (its signal).
   */
  silent: boolean | ((request: string) => boolean) = false;
  private readonly hanging = new Set<{ answer: () => void; lose: () => void }>();
  /** The shared Lager while no campaign is set; each campaign keeps its own (FakeCampaign.lager). */
  lager: Lager = EMPTY_LAGER;
  readonly campaigns: FakeCampaign[] = [];
  /** Open invite links: token to player id. */
  readonly invites = new Map<string, number>();
  /** Hand-outs (/offers), as server/offers.ts; tests read `offers.offers` and set `offers.rolls`. */
  readonly offers = new FakeOffers({
    clock: () => this.now,
    nameOf: (player) => this.players.find((p) => p.id === player)?.name ?? '',
    idOf: (name) => this.players.find((p) => p.name === name)?.id ?? 0,
    campaign: (id) => this.campaigns.find((c) => c.id === id) ?? null,
    lagerOf: (id) => this.lagerOf(id),
    setLager: (id, lager) => {
      const campaign = this.campaigns.find((c) => c.id === id);
      if (campaign) campaign.lager = lager;
    },
  });
  /** "Your turn" (/turns), as server/turns.ts; tests read `turns.turns`. */
  readonly turns = new FakeTurns({
    clock: () => this.now,
    nameOf: (player) => this.players.find((p) => p.id === player)?.name ?? '',
    campaign: (id) => this.campaigns.find((c) => c.id === id) ?? null,
  });
  /** How many codes /join made, for the next one's words. */
  private joined = 0;
  /** The Lager requests' ids seen so far. */
  private readonly requests = new Set<string>();
  private failures = 0;
  private nextDevice = 1;

  addPlayer(name: string, code: string): void {
    this.players.push({ id: this.players.length + 1, name, code });
  }

  /** A campaign of the group "Thursday group"; `gm` and `players` by name. Answers its id. */
  addCampaign(name: string, gm: string | null, players: string[]): number {
    const id = this.campaigns.length + 1;
    const idOf = (who: string): number => this.players.find((p) => p.name === who)?.id ?? 0;
    this.campaigns.push({
      id,
      name,
      group: 'Thursday group',
      gm: gm === null ? null : idOf(gm),
      players: players.map(idOf),
      lager: EMPTY_LAGER,
    });
    return id;
  }

  /** An invite link's token for a player, as the admin page makes it (server/campaigns.ts newInvite). */
  addInvite(player: string, token: string): void {
    const id = this.players.find((p) => p.name === player)?.id;
    if (id === undefined) throw new Error(`no player ${player}`);
    for (const [other, owner] of this.invites) if (owner === id) this.invites.delete(other);
    this.invites.set(token, id);
  }

  /** A campaign's Lager by id, for tests to look at. */
  lagerOf(id: number): Lager {
    return this.campaigns.find((c) => c.id === id)?.lager ?? EMPTY_LAGER;
  }

  /** The campaigns a player plays in or leads, oldest first (server/campaigns.ts campaignRows). */
  private campaignsOf(player: number): FakeCampaign[] {
    return this.campaigns.filter((c) => c.gm === player || c.players.includes(player));
  }

  /** GET /campaigns's list for a player. */
  private campaignList(player: number) {
    const nameOf = (id: number | null): string => this.players.find((p) => p.id === id)?.name ?? '';
    return this.campaignsOf(player).map((c) => ({
      id: c.id,
      name: c.name,
      group: c.group,
      gm: nameOf(c.gm),
      leads: c.gm === player,
      players: c.players.map(nameOf).sort(),
    }));
  }

  /** GET /campaigns: the list, with the characters in each campaign the player leads (server/campaigns.ts castOf). */
  private withCast(player: number) {
    return this.campaignList(player).map((campaign) => {
      if (!campaign.leads || !this.namesCharacters) return campaign;
      const characters = this.players
        .filter((p) => p.id !== player && campaign.players.includes(p.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .flatMap((p) =>
          [...(this.characters.get(p.id)?.values() ?? [])]
            .filter((c) => !c.deleted)
            .map((c) => c.meta as { name?: string; campaign?: number | 'none' })
            .filter((meta) => meta.name && (meta.campaign ?? this.campaignsOf(p.id)[0]?.id) === campaign.id)
            .map((meta) => ({ name: meta.name!, player: p.name }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
      return { ...campaign, characters };
    });
  }

  private newDevice(player: number, name: unknown): FakeDevice {
    const device: FakeDevice = {
      id: this.nextDevice++,
      player,
      name: String(name ?? 'Device'),
      token: `token-${this.nextDevice}-${Math.random().toString(BASE36).slice(AFTER_POINT)}`,
      created: this.now,
      lastSeen: this.now,
    };
    this.devices.push(device);
    return device;
  }

  /** POST /invite {invite}, as server/campaigns.ts invitePreview: uses nothing up. */
  private invitePreview(input: Record<string, unknown>): FakeAnswer {
    if (this.failures >= MAX_TRIES) return refuse(TOO_MANY, 'too many tries');
    const playerId = this.invites.get(typeof input.invite === 'string' ? input.invite : '');
    const player = this.players.find((p) => p.id === playerId);
    if (!player) {
      this.failures++;
      return refuse(UNAUTHORIZED, 'bad invite');
    }
    return answer(OK, { player: player.name, expires: this.now + INVITE_MS, campaigns: this.campaignList(player.id) });
  }

  /** POST /join {invite, device}, as server/campaigns.ts join. */
  private join(input: Record<string, unknown>): FakeAnswer {
    if (this.failures >= MAX_TRIES) return refuse(TOO_MANY, 'too many tries');
    const invite = typeof input.invite === 'string' ? input.invite : '';
    const playerId = this.invites.get(invite);
    const player = this.players.find((p) => p.id === playerId);
    if (!player) {
      this.failures++;
      return refuse(UNAUTHORIZED, 'bad invite');
    }
    this.invites.delete(invite);
    this.joined++;
    player.code = `lantern-quill-ember-${this.joined}`;
    // A new code signs out the devices that knew the old one.
    const others = this.devices.filter((d) => d.player !== player.id);
    this.devices.splice(0, this.devices.length, ...others);
    const device = this.newDevice(player.id, input.device);
    return answer(OK, {
      code: player.code,
      token: device.token,
      player: player.name,
      device: device.id,
      campaigns: this.campaignList(player.id),
    });
  }

  private deviceOf(headers: Record<string, string>): FakeDevice | null {
    const token = BEARER.exec(headers['authorization'] ?? '')?.[1];
    const device = this.devices.find((d) => d.token === token) ?? null;
    if (device) device.lastSeen = this.now;
    return device;
  }

  private leaseOf(character: FakeCharacter) {
    const lease = character.lease;
    if (!lease || lease.until <= this.now) return null;
    const device = this.devices.find((d) => d.id === lease.device);
    return { device: device?.name ?? '', deviceId: lease.device, since: lease.since, until: lease.until };
  }

  private summary(c: FakeCharacter) {
    const device = this.devices.find((d) => d.id === c.device);
    return {
      id: c.id,
      version: c.version,
      deleted: c.deleted,
      meta: c.meta,
      updated: c.updated,
      device: device?.name ?? null,
      lease: this.leaseOf(c),
    };
  }

  /** Why a write didn't take, as the real service says it (server/sync.ts refusalFor). */
  private refusal(c: FakeCharacter | undefined, device: FakeDevice): FakeAnswer {
    if (!c) return refuse(NOT_FOUND, 'not found');
    const lease = this.leaseOf(c);
    if (lease && lease.deviceId !== device.id) return refuse(LOCKED, 'open elsewhere', { lease });
    return refuse(CONFLICT, 'newer version', { version: c.version, updated: c.updated, deleted: c.deleted });
  }

  private free(c: FakeCharacter, device: FakeDevice): boolean {
    return !c.lease || c.lease.device === device.id || c.lease.until <= this.now;
  }

  handle(method: string, url: string, headers: Record<string, string>, body: unknown): FakeAnswer {
    const path = new URL(url).pathname;
    this.log.push(`${method} ${path}`);
    const input = (body ?? {}) as Record<string, unknown>;
    if (method === 'POST' && path === '/login') {
      if (this.failures >= MAX_TRIES) return refuse(TOO_MANY, 'too many tries');
      const code = String(input.code ?? '')
        .trim()
        .toLowerCase()
        .split(WORD_GAPS)
        .join('-');
      const player = this.players.find((p) => p.code === code);
      if (!player) {
        this.failures++;
        return refuse(UNAUTHORIZED, 'wrong code');
      }
      if (this.devices.filter((d) => d.player === player.id).length >= this.caps.devices) {
        return refuse(FORBIDDEN, 'too many devices', { max: this.caps.devices });
      }
      const device = this.newDevice(player.id, input.device);
      return answer(OK, { token: device.token, player: player.name, device: device.id });
    }
    if (method === 'POST' && path === '/invite') return this.invitePreview(input);
    if (method === 'POST' && path === '/join') return this.join(input);
    const device = this.deviceOf(headers);
    if (!device) return refuse(UNAUTHORIZED, 'signed out');
    if (method === 'GET' && path === '/campaigns') return answer(OK, { campaigns: this.withCast(device.player) });
    const mine = this.characters.get(device.player) ?? new Map<string, FakeCharacter>();
    this.characters.set(device.player, mine);

    if (method === 'GET' && path === '/devices') {
      const player = this.players.find((p) => p.id === device.player);
      const list = this.devices
        .filter((d) => d.player === device.player)
        .sort((a, b) => b.lastSeen - a.lastSeen)
        .map((d) => ({
          id: d.id,
          name: d.name,
          created: d.created,
          lastSeen: d.lastSeen,
          current: d.id === device.id,
        }));
      return answer(OK, { player: player?.name ?? '', devices: list });
    }
    const forget = DEVICE_PATH.exec(path);
    if (method === 'DELETE' && forget) {
      const at = this.devices.findIndex((d) => d.id === Number(forget[1]) && d.player === device.player);
      if (at < 0) return refuse(NOT_FOUND, 'not found');
      this.devices.splice(at, 1);
      return answer(NO_CONTENT);
    }
    if (method === 'GET' && path === '/news') return this.news(url, device);
    if (path === '/lager') return this.lagerRoute(method, url, device, input);
    if (path === '/offers' || path.startsWith('/offers/')) return this.offers.route(method, path, device.player, input);
    if (path === '/turns' || path.startsWith('/turns/')) return this.turns.route(method, path, device.player, input);
    if (method === 'GET' && path === '/characters') {
      const list = [...mine.values()].sort((a, b) => b.updated - a.updated).map((c) => this.summary(c));
      return answer(OK, { characters: list });
    }
    const one = CHARACTER_PATH.exec(path);
    if (!one) return refuse(NOT_FOUND, 'no such route');
    const id = one[1] ?? '';
    const c = mine.get(id);
    if (one[2]) {
      if (method === 'DELETE') {
        if (c?.lease?.device === device.id) c.lease = null;
        return answer(NO_CONTENT);
      }
      if (!c || c.deleted || !(this.free(c, device) || input.takeOver === true)) return this.refusal(c, device);
      const renewing = c.lease?.device === device.id && c.lease.until > this.now;
      c.lease = {
        device: device.id,
        since: renewing && c.lease ? c.lease.since : this.now,
        until: this.now + LEASE_MS,
      };
      return answer(OK, { since: c.lease.since, until: c.lease.until });
    }
    if (method === 'GET') return c ? answer(OK, { ...this.summary(c), data: c.data }) : refuse(NOT_FOUND, 'not found');
    const version = input.version;
    if (typeof version !== 'number') return refuse(BAD_REQUEST, 'bad body');
    if (method === 'PUT') {
      const live = [...mine.values()].filter((other) => !other.deleted && other.id !== id).length;
      if (live >= this.caps.characters) return refuse(FORBIDDEN, 'too many characters', { max: this.caps.characters });
      const bytes = (text: string): number => new TextEncoder().encode(text).length;
      const size = (meta: unknown, data: string): number => bytes(JSON.stringify(meta)) + bytes(data);
      const others = [...mine.values()].filter((other) => other.id !== id);
      const total = others.reduce((sum, other) => sum + size(other.meta, other.data), 0);
      if (total + size(input.meta, String(input.data)) > this.caps.megabytes * MEGABYTE) {
        return refuse(FORBIDDEN, 'too much data', { max: this.caps.megabytes });
      }
      if (version === 0) {
        if (c) return this.refusal(c, device);
        mine.set(id, {
          id,
          version: 1,
          deleted: false,
          meta: input.meta,
          data: String(input.data),
          updated: this.now,
          device: device.id,
          lease: null,
        });
        return answer(OK, { version: 1, updated: this.now });
      }
      if (!c || c.version !== version || !this.free(c, device)) return this.refusal(c, device);
      Object.assign(c, {
        version: version + 1,
        deleted: false,
        meta: input.meta,
        data: String(input.data),
        updated: this.now,
        device: device.id,
      });
      return answer(OK, { version: c.version, updated: this.now });
    }
    if (method === 'DELETE') {
      if (!c || c.version !== version || !this.free(c, device)) return this.refusal(c, device);
      Object.assign(c, {
        version: version + 1,
        deleted: true,
        // All that stays of its list entry (server/sync.ts metaOfDeleted).
        meta: { updated: (c.meta as { updated?: string }).updated },
        data: '',
        updated: this.now,
        device: device.id,
        lease: null,
      });
      return answer(OK, { version: c.version, updated: this.now });
    }
    return refuse(NOT_FOUND, 'no such route');
  }

  /**
   * The campaign a Lager request works on, as server/campaigns.ts campaignFor: the one it names if the player is in it,
   * else their oldest; a refusal when they are in none or not in that one. null while the fake has no campaigns.
   */
  private campaignOf(device: FakeDevice, named: unknown): FakeCampaign | null | FakeAnswer {
    if (!this.campaigns.length) return null;
    const asked = typeof named === 'string' && CAMPAIGN_ID.test(named) ? Number(named) : named;
    if (asked !== undefined && asked !== null && (typeof asked !== 'number' || !Number.isSafeInteger(asked))) {
      return refuse(BAD_REQUEST, 'bad campaign');
    }
    const mine = this.campaignsOf(device.player);
    const found = asked === undefined || asked === null ? mine[0] : mine.find((c) => c.id === asked);
    return found ?? refuse(FORBIDDEN, 'not in this campaign');
  }

  /** GET /news[?lager=first|:campaign], as server/news.ts: GET /offers and GET /turns in one, and the Lager's version. */
  private news(url: string, device: FakeDevice): FakeAnswer {
    const read = (route: FakeOffers | FakeTurns, path: string) =>
      route.route('GET', path, device.player, {}).body as object;
    const both = { ...read(this.offers, '/offers'), ...read(this.turns, '/turns') };
    const lager = new URL(url).searchParams.get('lager');
    if (lager === null) return answer(OK, both);
    const campaign = this.campaignOf(device, lager === FIRST_CAMPAIGN ? null : lager);
    if (campaign === null) return answer(OK, { ...both, lager: this.lager.version });
    if ('lager' in campaign) return answer(OK, { ...both, lager: campaign.lager.version });
    return campaign.status === FORBIDDEN ? answer(OK, { ...both, lager: null }) : campaign;
  }

  /** GET /lager[?campaign=&since=] and POST /lager {campaign, ops}, as server/lager.ts answers them. */
  private lagerRoute(method: string, url: string, device: FakeDevice, input: Record<string, unknown>): FakeAnswer {
    const query = new URL(url).searchParams;
    const campaign = this.campaignOf(device, method === 'GET' ? query.get('campaign') : input.campaign);
    if (campaign !== null && !('lager' in campaign)) return campaign;
    const lager = campaign?.lager ?? this.lager;
    if (method === 'GET') {
      const since = query.get('since');
      return answer(OK, since !== null && Number(since) === lager.version ? { version: lager.version } : lager);
    }
    if (method !== 'POST') return refuse(NOT_FOUND, 'no such route');
    const ops = input.ops;
    if (!Array.isArray(ops) || !ops.length || ops.length > LAGER_LIMITS.ops) return refuse(BAD_REQUEST, 'bad body');
    // A request sent again (after a lost answer) changes nothing the second time, as server/lager.ts.
    const request = typeof input.request === 'string' ? input.request : null;
    if (request !== null && this.requests.has(request)) return answer(OK, lager);
    const player = this.players.find((p) => p.id === device.player)?.name ?? '';
    const next = { ...applyOps(lager, ops as Op[], player, this.now), version: lager.version + 1 };
    const notes = noteBytes(next.items);
    if (notes > LAGER_LIMITS.notes && notes > noteBytes(lager.items)) {
      return refuse(BAD_REQUEST, NOTES_FULL, { max: LAGER_LIMITS.notes });
    }
    if (request !== null) this.requests.add(request);
    if (campaign) campaign.lager = next;
    else this.lager = next;
    return answer(OK, next);
  }

  /** Whether this request gets no answer now (`silent`). */
  hangs(method: string, url: string): boolean {
    return typeof this.silent === 'function' ? this.silent(`${method} ${new URL(url).pathname}`) : this.silent;
  }

  /** How many requests wait for an answer that doesn't come. */
  get hangingCount(): number {
    return this.hanging.size;
  }

  /** The line is back: the hanging requests reach the service now, in the order they were made. */
  answerHanging(): void {
    this.silent = false;
    [...this.hanging].forEach((request) => request.answer());
  }

  /** The hanging requests are given up, as after the app's timeout. */
  loseHanging(): void {
    [...this.hanging].forEach((request) => request.lose());
  }

  private hang(signal?: AbortSignal | null): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = {
        answer: () => {
          this.hanging.delete(request);
          resolve();
        },
        lose: () => {
          this.hanging.delete(request);
          reject(new DOMException('The operation timed out.', 'TimeoutError'));
        },
      };
      this.hanging.add(request);
      signal?.addEventListener('abort', request.lose);
    });
  }

  /** The service as `fetch` (the unit tests' SyncApi uses it). */
  readonly fetcher = async (url: string, init: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('NetworkError when attempting to fetch resource.');
    if (this.hangs(init.method ?? 'GET', url)) await this.hang(init.signal);
    const headers = Object.fromEntries(
      Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]),
    );
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    const { status, body: out } = this.handle(init.method ?? 'GET', url, headers, body);
    return new Response(status === NO_CONTENT ? null : JSON.stringify(out), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}
