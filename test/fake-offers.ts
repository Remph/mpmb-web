// Hand-outs for the sync service stand-in (test/fake-sync.ts), as server/offers.ts answers them: the same routes,
// states and refusals, in memory. What the answers lead to comes from the shared `settle`, so only the bookkeeping is
// written twice. server/offers.test.ts tests the real one; when the two disagree, the real one is right.
import { applyOps, noteBytes, type Lager, type Op } from '../src/lager/lager.ts';
import { LAGER_LIMITS } from '../src/lager/protocol.ts';
import {
  OFFER_KEEP_MS,
  OFFER_LIMITS,
  ROLL_SIDES,
  settle,
  WON_COUNTS_MS,
  type Offer,
  type OfferState,
} from '../src/offers/protocol.ts';

const OK = 200;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
/** A roll-off needs two who want the item (server/offers.ts ROLL_OFF_MIN). */
const ROLL_OFF_MIN = 2;
/** The Lager's word for an item that lies in it. */
const IN_LAGER = 'Lager';
const RUNNING: readonly OfferState[] = ['open', 'contested', 'rolling', 'won'];
const DECIDABLE: readonly OfferState[] = ['open', 'contested', 'rolling'];
/**
 * One offer's route: "/offers/3/answer" gives 3 and "answer"; "/offers/x/answer" doesn't match.
 * Try it: https://regex101.com/?regex=%5E%5C%2Foffers%5C%2F(%5Cd%2B)%5C%2F(%5Ba-z%5D%2B)%24&testString=%2Foffers%2F3%2Fanswer
 */
const OFFER_PATH = /^\/offers\/(\d+)\/([a-z]+)$/;

/** What the fake service lends its hand-outs: who is who, and the campaigns' Lagers. */
export interface OfferHost {
  clock(): number;
  nameOf(player: number): string;
  idOf(name: string): number;
  /** A campaign's game master and players by id, or null when there is no such campaign. */
  campaign(id: number): { gm: number | null; players: number[] } | null;
  lagerOf(campaign: number): Lager;
  setLager(campaign: number, lager: Lager): void;
}

interface Answer {
  status: number;
  body: unknown;
}

const answer = (status: number, body: unknown): Answer => ({ status, body });
const refuse = (status: number, error: string): Answer => answer(status, { error });

export class FakeOffers {
  readonly offers: Offer[] = [];
  /** The d20s the next rolls come up with, for tests that need a tie; random once used up. */
  readonly rolls: number[] = [];

  private readonly host: OfferHost;
  /** The request each offer was made with: sent again, it answers with that offer. */
  private readonly requests = new Map<number, string>();

  constructor(host: OfferHost) {
    this.host = host;
  }

  private leads(campaign: number, player: number): boolean {
    return this.host.campaign(campaign)?.gm === player;
  }

  private plays(campaign: number, player: number): boolean {
    return Boolean(this.host.campaign(campaign)?.players.includes(player));
  }

  route(method: string, path: string, player: number, input: Record<string, unknown>): Answer {
    if (path === '/offers' && method === 'GET') return answer(OK, { offers: this.listFor(player) });
    if (path === '/offers' && method === 'POST') return this.make(player, input);
    const one = OFFER_PATH.exec(path);
    const offer = this.offers.find((entry) => entry.id === Number(one?.[1]));
    if (!one || method !== 'POST') return refuse(NOT_FOUND, 'not found');
    if (!offer) return refuse(NOT_FOUND, 'not found');
    const routes: Record<string, () => Answer | null> = {
      answer: () => this.answer(offer, player, input),
      roll: () => this.roll(offer, player),
      decide: () => this.decide(offer, player, input),
      taken: () => this.taken(offer, player, input),
    };
    const run = routes[one[2] ?? ''];
    if (!run) return refuse(NOT_FOUND, 'not found');
    const before = offer.state;
    const refused = run();
    if (refused) return refused;
    this.settled(offer, before);
    return answer(OK, structuredClone(offer));
  }

  private listFor(player: number): Offer[] {
    const since = this.host.clock() - OFFER_KEEP_MS;
    return this.offers
      .filter((offer) => RUNNING.includes(offer.state) || offer.updated > since)
      .filter(
        (offer) =>
          this.leads(offer.campaign, player) ||
          (this.plays(offer.campaign, player) &&
            offer.replies.some((reply) => reply.player === this.host.nameOf(player))),
      )
      .map((offer) => structuredClone(offer));
  }

  private make(player: number, input: Record<string, unknown>): Answer {
    const campaign = typeof input.campaign === 'number' ? input.campaign : 0;
    const table = this.host.campaign(campaign);
    if (!table || table.gm !== player) return refuse(FORBIDDEN, 'not the game master');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > OFFER_LIMITS.name) return refuse(BAD_REQUEST, 'bad name');
    const players = table.players.filter((id) => id !== player).map((id) => this.host.nameOf(id));
    const to = input.to === undefined || input.to === null ? null : players.find((who) => who === input.to);
    if (to === undefined) return refuse(BAD_REQUEST, 'bad player');
    const asked = to ? [to] : players;
    if (!asked.length) return refuse(CONFLICT, 'no players');
    const known = this.offers.find((offer) => this.requests.get(offer.id) === `${campaign}:${String(input.request)}`);
    if (input.request !== undefined && known) return answer(OK, structuredClone(known));
    const open = this.offers.filter((offer) => offer.campaign === campaign && DECIDABLE.includes(offer.state));
    if (open.length >= OFFER_LIMITS.open) return refuse(CONFLICT, 'too many offers');
    const since = this.host.clock() - WON_COUNTS_MS;
    const won = this.offers.filter((o) => o.campaign === campaign && o.state === 'won' && o.updated > since);
    if (won.length >= OFFER_LIMITS.won) return refuse(CONFLICT, 'too many offers');
    const offer: Offer = {
      id: this.offers.length + 1,
      campaign,
      name,
      rarity: typeof input.rarity === 'string' ? (input.rarity as Offer['rarity']) : '',
      note: typeof input.note === 'string' ? input.note.trim() : '',
      by: this.host.nameOf(player),
      to,
      state: to ? 'won' : 'open',
      winner: to,
      round: 0,
      created: this.host.clock(),
      updated: this.host.clock(),
      replies: asked.sort().map((who) => ({ player: who, answer: null, roll: null, rolling: false })),
    };
    this.offers.push(offer);
    if (input.request !== undefined) this.requests.set(offer.id, `${campaign}:${String(input.request)}`);
    return answer(OK, structuredClone(offer));
  }

  private replyOf(offer: Offer, player: number) {
    return offer.replies.find((reply) => reply.player === this.host.nameOf(player));
  }

  private answer(offer: Offer, player: number, input: Record<string, unknown>): Answer | null {
    if (typeof input.want !== 'boolean') return refuse(BAD_REQUEST, 'bad answer');
    if (offer.state !== 'open') return refuse(CONFLICT, 'not open');
    const reply = this.replyOf(offer, player);
    if (!reply) return refuse(FORBIDDEN, 'not asked');
    reply.answer = input.want ? 'want' : 'pass';
    return null;
  }

  private roll(offer: Offer, player: number): Answer | null {
    const reply = this.replyOf(offer, player);
    if (offer.state !== 'rolling' || !reply?.rolling || reply.roll !== null) return refuse(CONFLICT, 'not rolling');
    reply.roll = this.rolls.shift() ?? 1 + Math.floor(Math.random() * ROLL_SIDES);
    return null;
  }

  private decide(offer: Offer, player: number, input: Record<string, unknown>): Answer | null {
    if (!this.leads(offer.campaign, player)) return refuse(FORBIDDEN, 'not the game master');
    // Once won, it can only be ended: taken back, or sent to the Lager.
    const ends = input.lager === true || input.cancel === true;
    if (!DECIDABLE.includes(offer.state) && !(offer.state === 'won' && ends)) return refuse(CONFLICT, 'decided');
    const set = (state: OfferState, winner: string | null) => {
      Object.assign(offer, { state, winner, updated: this.host.clock() });
      return null;
    };
    if (typeof input.winner === 'string') {
      const reply = offer.replies.find((entry) => entry.player === input.winner);
      return reply ? set('won', reply.player) : refuse(BAD_REQUEST, 'bad player');
    }
    if (input.roll === true) {
      // On already: asked again, it goes on as it is.
      if (offer.state === 'rolling') return null;
      if (offer.replies.filter((entry) => entry.answer === 'want').length < ROLL_OFF_MIN) {
        return refuse(CONFLICT, 'nothing to roll for');
      }
      offer.replies.forEach((entry) => Object.assign(entry, { roll: null, rolling: entry.answer === 'want' }));
      return set('rolling', null);
    }
    if (input.lager === true) return set('lager', null);
    if (input.cancel === true) return set('cancelled', null);
    return refuse(BAD_REQUEST, 'bad decision');
  }

  /** The place and name of the last good "taken", for settled() to put into the Lager. */
  private took: { place: string; name: string } | null = null;

  private taken(offer: Offer, player: number, input: Record<string, unknown>): Answer | null {
    const place = typeof input.place === 'string' ? input.place.trim() : '';
    if (!place || place.length > LAGER_LIMITS.place) return refuse(BAD_REQUEST, 'bad place');
    if (offer.state !== 'won' || offer.winner !== this.host.nameOf(player)) return refuse(CONFLICT, 'not yours');
    if (!this.plays(offer.campaign, player) && !this.leads(offer.campaign, player)) {
      return refuse(CONFLICT, 'not yours');
    }
    Object.assign(offer, { state: 'taken', updated: this.host.clock() });
    this.took = { place, name: typeof input.name === 'string' && input.name.trim() ? input.name.trim() : offer.name };
    return null;
  }

  /** Settles the offer after a change and puts it into the Lager when it ended there or was taken. */
  private settled(offer: Offer, before: OfferState): void {
    const next = settle(offer, offer.replies);
    if (next.nextRound) {
      const tied = next.nextRound;
      offer.replies.forEach((reply) => Object.assign(reply, { roll: null, rolling: tied.includes(reply.player) }));
      Object.assign(offer, { round: offer.round + 1, updated: this.host.clock() });
    } else if (next.state !== offer.state) {
      Object.assign(offer, { state: next.state, winner: next.winner, updated: this.host.clock() });
    }
    if (offer.state === 'lager' && before !== 'lager') this.toLager(offer, IN_LAGER, offer.name);
    if (offer.state === 'taken' && before !== 'taken' && this.took)
      this.toLager(offer, this.took.place, this.took.name);
    this.took = null;
  }

  private toLager(offer: Offer, place: string, name: string): void {
    const lager = this.host.lagerOf(offer.campaign);
    const group = lager.groups.find((entry) => entry.kind === 'place');
    const groupId = group?.id ?? `offers-${offer.id}`;
    const ops: Op[] = group ? [] : [{ op: 'addGroup', id: groupId, name: 'Magic items', kind: 'place' }];
    ops.push({
      op: 'add',
      id: `offer-${offer.id}`,
      group: groupId,
      name,
      count: 1,
      place,
      note: noteBytes([...lager.items, offer]) <= LAGER_LIMITS.notes ? offer.note : '',
      rarity: offer.rarity,
    });
    const next = applyOps(lager, ops, offer.by, this.host.clock());
    this.host.setLager(offer.campaign, { ...next, version: lager.version + 1 });
  }
}
