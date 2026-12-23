// The sync service's routes as the app calls them (server/README.md has the table). Every answer is JSON; a
// refusal comes as a SyncRefused with its status, a request that never got an answer (offline, the service down,
// too slow) as SyncOffline, so the app can tell "try again later" from "the service said no".
import { FIRST_CAMPAIGN, type News } from '../news/protocol.ts';
import type { Offer } from '../offers/protocol.ts';
import type { TurnSend } from '../turns/protocol.ts';

/**
 * Where the service runs, named when the app is built (VITE_SYNC_URL), usually its own subdomain, since many hosts
 * run Node per (sub)domain; its origin must also be in the CSP's connect-src (public/.htaccess). Nothing is built in,
 * so a copy hosted elsewhere never sends its players' codes to someone else's service. '' = no sync for this copy.
 */
const SYNC_URL: string = (import.meta.env.VITE_SYNC_URL as string | undefined) ?? '';

/** Long enough for a slow phone line with a big save, short enough that "offline" doesn't keep the player waiting. */
const TIMEOUT_MS = 20_000;
/**
 * For requests of a few hundred bytes each way: on a line that loses some of them, a lost one is found out sooner and
 * the next try gets its chance. They are asked again or sent again anyway.
 */
const QUICK_MS = 8_000;
/** Up to this many Lager ops make a small request (a list import has hundreds). */
const SMALL_OPS = 20;

/** The service's answers the app tells apart. */
export const SIGNED_OUT = 401;
/** A cap per player (server/sync.ts CAPS): too many characters, devices or megabytes; the body's `max` says how many. */
export const CAP_REACHED = 403;
export const NOT_FOUND = 404;
export const NEWER_VERSION = 409;
export const OPEN_ELSEWHERE = 423;
export const TOO_MANY_TRIES = 429;
/** From here on an answer is the server's trouble (Plesk's page for a stopped app): try later. */
const SERVER_TROUBLE = 500;
const NO_CONTENT = 204;

/** Another device has the character open: who, and since when (ms since 1970). */
export interface Lease {
  device: string;
  deviceId: number;
  since: number;
  until: number;
}

/** A character as the service lists it (its `meta` is the app's list entry, unchecked). */
export interface ServerCharacter {
  id: string;
  version: number;
  deleted: boolean;
  meta: unknown;
  updated: number;
  /** The device that saved it last. */
  device: string | null;
  lease: Lease | null;
}

export interface SyncDevice {
  id: number;
  name: string;
  created: number;
  lastSeen: number;
  current: boolean;
}

/** A campaign the player plays in or runs, as the service lists it. */
export interface Campaign {
  id: number;
  name: string;
  /** The group's name. */
  group: string;
  /** The game master's name ('' while the campaign has none). */
  gm: string;
  /** Whether this player is its game master. */
  leads: boolean;
  /** The players' names. */
  players: string[];
  /**
   * The characters in it, for its game master only: their names and who plays them. Missing for everyone else, and
   * from a service older than this app.
   */
  characters?: CastMember[];
}

/** A character of a campaign as its game master learns of it. */
export interface CastMember {
  name: string;
  player: string;
}

/** What an invite link is for, asked before it is used: whose it is, their campaigns, and when it runs out (ms). */
export interface InvitePreview {
  player: string;
  expires: number;
  campaigns: Campaign[];
}

/** What an invite link gives this device: the player's new code (shown once), and the device's sign-in. */
export interface JoinAnswer {
  code: string;
  token: string;
  player: string;
  device: number;
  campaigns: Campaign[];
}

/** The game master's call on an offer (POST /offers/:id/decide). */
export type OfferDecision = { winner: string } | { roll: true } | { lager: true } | { cancel: true };

/** The service answered with an error status (the constants above). */
export class SyncRefused extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(typeof body.error === 'string' ? body.error : `status ${status}`);
  }

  /** The lease of the device that holds the character (a 423). */
  get lease(): Lease | null {
    return isLease(this.body.lease) ? this.body.lease : null;
  }
}

/** No answer: no network, the service down or too slow. */
export class SyncOffline extends Error {}

function isLease(value: unknown): value is Lease {
  const lease = value as Lease | null;
  return Boolean(lease) && typeof lease?.device === 'string' && typeof lease.since === 'number';
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export class SyncApi {
  constructor(
    /** The device's token, or null before it has one. */
    private readonly token: () => string | null,
    private readonly base: string = SYNC_URL,
    private readonly fetcher: Fetch = (url, init) => fetch(url, init),
  ) {}

  /** Whether this copy of the app has a service to call at all (SYNC_URL). */
  get available(): boolean {
    return this.base !== '';
  }

  private async call<T>(method: string, path: string, body?: unknown, wait = TIMEOUT_MS): Promise<T> {
    const token = this.token();
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;
    let response: Response;
    try {
      response = await this.fetcher(new URL(path, this.base).href, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        // No cookies: the token is the only key, so another site can't make the browser send one.
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(wait),
      });
    } catch (err) {
      throw new SyncOffline(err instanceof Error ? err.message : String(err));
    }
    if (response.status === NO_CONTENT) return undefined as T;
    let answer: unknown = null;
    try {
      answer = await response.json();
    } catch {
      // A proxy's HTML error page, or the answer broke off: no service behind it right now.
      if (response.ok || response.status >= SERVER_TROUBLE) throw new SyncOffline(`status ${response.status}`);
    }
    if (!response.ok) {
      // Plesk's own pages for a stopped app (502, 503) are "try later", not a refusal.
      if (response.status >= SERVER_TROUBLE) throw new SyncOffline(`status ${response.status}`);
      throw new SyncRefused(response.status, (answer ?? {}) as Record<string, unknown>);
    }
    return answer as T;
  }

  login(code: string, device: string): Promise<{ token: string; player: string; device: number }> {
    return this.call('POST', '/login', { code, device });
  }

  /**
   * Opens an invite link: the service makes the player's code, signs this device in with it and answers with both,
   * once. The invite works only this one time.
   */
  join(invite: string, device: string): Promise<JoinAnswer> {
    return this.call('POST', '/join', { invite, device });
  }

  /** What an invite link is for; uses nothing up. */
  invite(invite: string): Promise<InvitePreview> {
    return this.call('POST', '/invite', { invite });
  }

  /** The campaigns this player plays in or runs. */
  async campaigns(): Promise<Campaign[]> {
    return (await this.call<{ campaigns: Campaign[] }>('GET', '/campaigns')).campaigns;
  }

  devices(): Promise<{ player: string; devices: SyncDevice[] }> {
    return this.call('GET', '/devices', undefined, QUICK_MS);
  }

  forgetDevice(id: number): Promise<void> {
    return this.call('DELETE', `/devices/${id}`);
  }

  async characters(): Promise<ServerCharacter[]> {
    return (await this.call<{ characters: ServerCharacter[] }>('GET', '/characters')).characters;
  }

  character(id: string): Promise<ServerCharacter & { data: string }> {
    return this.call('GET', `/characters/${encodeURIComponent(id)}`);
  }

  save(id: string, version: number, meta: object, data: string): Promise<{ version: number; updated: number }> {
    return this.call('PUT', `/characters/${encodeURIComponent(id)}`, { version, meta, data });
  }

  remove(id: string, version: number): Promise<{ version: number; updated: number }> {
    return this.call('DELETE', `/characters/${encodeURIComponent(id)}`, { version });
  }

  hold(id: string, takeOver = false): Promise<{ since: number; until: number }> {
    return this.call('POST', `/characters/${encodeURIComponent(id)}/lease`, { takeOver }, QUICK_MS);
  }

  release(id: string): Promise<void> {
    return this.call('DELETE', `/characters/${encodeURIComponent(id)}/lease`, undefined, QUICK_MS);
  }

  /**
   * A campaign's Lager; only `{version}` when it is still at `since`. Without a campaign the service answers with the
   * player's first one.
   */
  lager(since: number | null, campaign: number | null = null): Promise<unknown> {
    const query = new URLSearchParams();
    if (campaign !== null) query.set('campaign', String(campaign));
    if (since !== null) query.set('since', String(since));
    const text = query.toString();
    return this.call('GET', text ? `/lager?${text}` : '/lager', undefined, since === null ? TIMEOUT_MS : QUICK_MS);
  }

  /**
   * Changes to a campaign's Lager; the answer is the Lager after them. `request` names this request: sent again with
   * the same one after a lost answer, the service applies it only once.
   */
  changeLager(ops: readonly object[], request: string, campaign: number | null = null): Promise<unknown> {
    const body = campaign === null ? { ops, request } : { campaign, ops, request };
    // An imported list is a big request; taps are small ones.
    return this.call('POST', '/lager', body, ops.length > SMALL_OPS ? TIMEOUT_MS : QUICK_MS);
  }

  /**
   * The hand-outs of the player's campaigns (those that still run, and those that ended within the last hour), and
   * where the player has the turn or is next. With `lager` also the version that campaign's Lager is at (null: the
   * player's first campaign).
   */
  news(lager?: number | null): Promise<News> {
    const path = lager === undefined ? '/news' : `/news?lager=${lager ?? FIRST_CAMPAIGN}`;
    return this.call('GET', path, undefined, QUICK_MS);
  }

  /** The game master offers an item to a campaign's players, or gives it to one of them (`to`); once per `request`. */
  offer(item: {
    campaign: number;
    name: string;
    rarity?: string;
    note?: string;
    to?: string | null;
    request?: string;
  }): Promise<Offer> {
    return this.call('POST', '/offers', item, QUICK_MS);
  }

  answerOffer(id: number, want: boolean): Promise<Offer> {
    return this.call('POST', `/offers/${id}/answer`, { want }, QUICK_MS);
  }

  /** A roll-off's d20, rolled by the service. */
  rollOffer(id: number): Promise<Offer> {
    return this.call('POST', `/offers/${id}/roll`, {}, QUICK_MS);
  }

  /** The game master's call on an offer: a winner, a roll-off, the Lager, or taking it back. */
  decideOffer(id: number, decision: OfferDecision): Promise<Offer> {
    return this.call('POST', `/offers/${id}/decide`, decision, QUICK_MS);
  }

  /** The winner put the item into a character (`place`, its name), by the name the sheet gave it. */
  takeOffer(id: number, place: string, name: string): Promise<Offer> {
    return this.call('POST', `/offers/${id}/taken`, { place, name }, QUICK_MS);
  }

  /** The game master's fight after a turn, for the players' "Your turn" bars. */
  async sendTurn(campaign: number, turn: TurnSend): Promise<void> {
    await this.call('PUT', `/turns/${campaign}`, turn, QUICK_MS);
  }

  /** The game master's fight ended: the players' bars go away. */
  async endTurns(campaign: number): Promise<void> {
    await this.call('DELETE', `/turns/${campaign}`, {}, QUICK_MS);
  }
}
