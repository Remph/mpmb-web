// Hand-outs: the game master offers an item to the campaign (or one player), players answer Want or Pass, and
// src/offers/protocol.ts's `settle` says what the answers lead to. A roll-off's d20 is rolled here, not on the
// devices, so nobody's device can roll a 20 every time. An offer nobody wants goes into the campaign's Lager here
// too, so it lands even when the game master's device is closed by then.
import { randomInt, randomUUID } from 'node:crypto';
import { LAGER_LIMITS, RARITIES, type Rarity } from '../src/lager/protocol.ts';
import {
  OFFER_KEEP_MS,
  OFFER_LIMITS,
  ROLL_SIDES,
  settle,
  WON_COUNTS_MS,
  type Offer,
  type OfferAnswer,
  type OfferState,
} from '../src/offers/protocol.ts';
import type { Queries } from './db.ts';
import { BAD_REQUEST, CONFLICT, FORBIDDEN, isRecord, NOT_FOUND, Refusal } from './http.ts';
import { applyOps, nextVersion, noteFits } from './lager.ts';
import type { Context, Device } from './sync.ts';

/** A roll-off needs two who want the item: with one, they simply get it. */
const ROLL_OFF_MIN = 2;

/** The group a Lager gets for an offer nobody wanted, when it has no magic item group yet. */
const NEW_GROUP_NAME = 'Magic items';

/** How long an ended offer is kept: no longer listed after an hour (OFFER_KEEP_MS), only its request id still counts. */
const ENDED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** The Lager's own word for an item that lies in it (src/lager/lager.ts IN_LAGER). */
const IN_LAGER = 'Lager';

interface OfferRow {
  id: number;
  campaign_id: number;
  name: string;
  rarity: string;
  note: string;
  by_name: string | null;
  to_name: string | null;
  to_player_id: number | null;
  state: OfferState;
  winner_name: string | null;
  winner_player_id: number | null;
  round: number;
  created: number;
  updated: number;
}

interface ReplyRow {
  offer_id: number;
  player_id: number;
  name: string;
  answer: OfferAnswer | null;
  roll: number | null;
  rolling: number;
}

const OFFER_COLUMNS = `o.id, o.campaign_id, o.name, o.rarity, o.note, b.name AS by_name, t.name AS to_name,
  o.to_player_id, o.state, w.name AS winner_name, o.winner_player_id, o.round, o.created, o.updated`;
const OFFER_FROM = `offers o LEFT JOIN players b ON b.id = o.by_player_id LEFT JOIN players t ON t.id = o.to_player_id
  LEFT JOIN players w ON w.id = o.winner_player_id`;

const rarityOf = (value: string): Rarity | '' => RARITIES.find((word) => word === value) ?? '';

function offerOf(row: OfferRow, replies: ReplyRow[]): Offer {
  return {
    id: row.id,
    campaign: row.campaign_id,
    name: row.name,
    rarity: rarityOf(row.rarity),
    note: row.note,
    by: row.by_name ?? '',
    to: row.to_name,
    state: row.state,
    winner: row.winner_name,
    round: row.round,
    created: Number(row.created),
    updated: Number(row.updated),
    replies: replies
      .filter((reply) => reply.offer_id === row.id)
      .map((reply) => ({
        player: reply.name,
        answer: reply.answer,
        roll: reply.roll,
        rolling: Boolean(reply.rolling),
      })),
  };
}

async function repliesOf(db: Queries, ids: number[]): Promise<ReplyRow[]> {
  if (!ids.length) return [];
  return db.rows<ReplyRow>(
    `SELECT r.offer_id, r.player_id, p.name, r.answer, r.roll, r.rolling FROM offer_replies r
     JOIN players p ON p.id = r.player_id WHERE r.offer_id IN (${ids.map(() => '?').join(', ')}) ORDER BY p.name`,
    ids,
  );
}

/** Deletes the offers that ended long ago; those still running stay, however old. app.ts runs it at most once an hour. */
export async function forgetEndedOffers(db: Queries, now: number): Promise<void> {
  await db.change("DELETE FROM offers WHERE state IN ('taken', 'lager', 'cancelled') AND updated <= ?", [
    now - ENDED_KEEP_MS,
  ]);
}

/**
 * GET /offers: the offers of every campaign the player plays in or leads that still matter: those running, and
 * those that ended within the last hour, so each device sees how they ended. Oldest first.
 */
export async function listOffers({ db, now }: Context, device: Device): Promise<{ offers: Offer[] }> {
  const rows = await db.rows<OfferRow>(
    `SELECT ${OFFER_COLUMNS} FROM ${OFFER_FROM}
     WHERE (o.state IN ('open', 'contested', 'rolling', 'won') OR o.updated > ?)
       AND (EXISTS (SELECT 1 FROM offer_replies r JOIN campaign_players cp ON cp.player_id = r.player_id
             WHERE r.offer_id = o.id AND cp.campaign_id = o.campaign_id AND r.player_id = ?)
         OR EXISTS (SELECT 1 FROM campaigns c WHERE c.id = o.campaign_id AND c.gm_player_id = ?))
     ORDER BY o.id`,
    [now - OFFER_KEEP_MS, device.playerId, device.playerId],
  );
  const replies = await repliesOf(
    db,
    rows.map((row) => row.id),
  );
  return { offers: rows.map((row) => offerOf(row, replies)) };
}

async function oneOffer(db: Queries, id: number, lock = false): Promise<Offer> {
  const [row] = await db.rows<OfferRow>(
    `SELECT ${OFFER_COLUMNS} FROM ${OFFER_FROM} WHERE o.id = ?${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  if (!row) throw new Refusal(NOT_FOUND, 'not found');
  return offerOf(row, await repliesOf(db, [id]));
}

/** Whether the player plays in the campaign or leads it. */
async function isIn(db: Queries, campaign: number, playerId: number): Promise<boolean> {
  const [row] = await db.rows<{ campaign_id: number }>(
    'SELECT campaign_id FROM campaign_players WHERE campaign_id = ? AND player_id = ?',
    [campaign, playerId],
  );
  return Boolean(row) || leads(db, campaign, playerId);
}

async function leads(db: Queries, campaign: number, playerId: number): Promise<boolean> {
  const [row] = await db.rows<{ id: number }>('SELECT id FROM campaigns WHERE id = ? AND gm_player_id = ?', [
    campaign,
    playerId,
  ]);
  return Boolean(row);
}

function textOf(value: unknown, max: number, what: string, required: boolean): string {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string') throw new Refusal(BAD_REQUEST, `bad ${what}`);
  const text = value.trim();
  if ((required && !text) || text.length > max) throw new Refusal(BAD_REQUEST, `bad ${what}`);
  return text;
}

/** A request's own id ("3f2c…-0"), so the same offer sent again after a lost answer isn't made twice; or null. */
function requestOf(value: unknown): string | null {
  if (value === undefined) return null;
  // Letters, digits and "-", at most 64: "3f2c9a-0" passes, "" and "a b" don't.
  if (typeof value !== 'string' || !/^[\da-z-]{1,64}$/i.test(value)) throw new Refusal(BAD_REQUEST, 'bad request id');
  return value;
}

/**
 * POST /offers {campaign, name, rarity?, note?, to?, request?}: the game master offers an item to the campaign's
 * players, or gives it to one of them (`to`, a player's name). Only the campaign's game master may. The same `request`
 * again answers with the offer it made the first time.
 */
export async function makeOffer(context: Context, device: Device, body: Record<string, unknown>): Promise<Offer> {
  const { db, now } = context;
  if (!isRecord(body)) throw new Refusal(BAD_REQUEST, 'bad body');
  const campaign = typeof body.campaign === 'number' && Number.isSafeInteger(body.campaign) ? body.campaign : 0;
  if (!(await leads(db, campaign, device.playerId))) throw new Refusal(FORBIDDEN, 'not the game master');
  const name = textOf(body.name, OFFER_LIMITS.name, 'name', true);
  const note = textOf(body.note, OFFER_LIMITS.note, 'note', false);
  const rarity = body.rarity === undefined ? '' : rarityOf(String(body.rarity));
  const request = requestOf(body.request);
  const players = await db.rows<{ id: number; name: string }>(
    `SELECT p.id, p.name FROM campaign_players cp JOIN players p ON p.id = cp.player_id
     WHERE cp.campaign_id = ? AND p.id <> ?`,
    [campaign, device.playerId],
  );
  const to = body.to === undefined || body.to === null ? null : players.find((player) => player.name === body.to);
  if (to === undefined) throw new Refusal(BAD_REQUEST, 'bad player');
  const asked = to ? [to] : players;
  if (!asked.length) throw new Refusal(CONFLICT, 'no players');
  const id = await db.transaction(async (tx) => {
    // One new offer at a time per campaign, so the look-up and the count below see the one made just before.
    await tx.rows('SELECT id FROM campaigns WHERE id = ? FOR UPDATE', [campaign]);
    const [made] = await tx.rows<{ id: number }>('SELECT id FROM offers WHERE campaign_id = ? AND request = ?', [
      campaign,
      request,
    ]);
    if (made) return made.id;
    const [open] = await tx.rows<{ n: number }>(
      "SELECT COUNT(*) AS n FROM offers WHERE campaign_id = ? AND state IN ('open', 'contested', 'rolling')",
      [campaign],
    );
    if (Number(open?.n) >= OFFER_LIMITS.open) throw new Refusal(CONFLICT, 'too many offers');
    const [won] = await tx.rows<{ n: number }>(
      "SELECT COUNT(*) AS n FROM offers WHERE campaign_id = ? AND state = 'won' AND updated > ?",
      [campaign, now - WON_COUNTS_MS],
    );
    if (Number(won?.n) >= OFFER_LIMITS.won) throw new Refusal(CONFLICT, 'too many offers');
    const { insertId } = await tx.change(
      // Offered to one player, it is theirs at once: there is nobody to share it with.
      `INSERT INTO offers (campaign_id, request, name, rarity, note, by_player_id, to_player_id, state,
         winner_player_id, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        campaign,
        request,
        name,
        rarity,
        note,
        device.playerId,
        to?.id ?? null,
        to ? 'won' : 'open',
        to?.id ?? null,
        now,
        now,
      ],
    );
    await tx.change(
      `INSERT INTO offer_replies (offer_id, player_id) VALUES ${asked.map(() => '(?, ?)').join(', ')}`,
      asked.flatMap((player) => [insertId, player.id]),
    );
    return insertId;
  });
  return oneOffer(db, id);
}

/** Writes what `settle` says the answers lead to. */
async function applySettled(context: Context, tx: Queries, offer: Offer): Promise<void> {
  const next = settle(offer, offer.replies);
  const winner = next.winner === null ? null : await playerId(tx, next.winner);
  if (next.nextRound) {
    // A tie: those who tied roll again, everyone else is out.
    await tx.change('UPDATE offer_replies SET roll = NULL, rolling = 0 WHERE offer_id = ?', [offer.id]);
    const tied = await tx.rows<{ id: number }>(
      `SELECT id FROM players WHERE name IN (${next.nextRound.map(() => '?').join(', ')})`,
      next.nextRound,
    );
    await tx.change(
      `UPDATE offer_replies SET rolling = 1 WHERE offer_id = ? AND player_id IN (${tied.map(() => '?').join(', ')})`,
      [offer.id, ...tied.map((row) => row.id)],
    );
    await tx.change('UPDATE offers SET round = round + 1, updated = ? WHERE id = ?', [context.now, offer.id]);
    return;
  }
  if (next.state === offer.state) return;
  await tx.change('UPDATE offers SET state = ?, winner_player_id = ?, updated = ? WHERE id = ?', [
    next.state,
    winner,
    context.now,
    offer.id,
  ]);
}

async function playerId(db: Queries, name: string): Promise<number> {
  const [row] = await db.rows<{ id: number }>('SELECT id FROM players WHERE name = ?', [name]);
  return row?.id ?? 0;
}

/**
 * The offer's item as a new entry in its campaign's Lager, in the first magic item group (made when there is none):
 * in the Lager itself, or with the character the winner put it into (`place`, and the name the sheet gave it). In the
 * transaction that moves the offer on: both count or neither, and only one request moves it on, so the item is there
 * exactly once. With no room left for its note it goes in without: refused, the offer could never end.
 */
async function toLager(
  { now }: Context,
  tx: Queries,
  offer: Offer,
  by: number | null,
  place = IN_LAGER,
  name = offer.name,
): Promise<void> {
  const stamp = [now, by];
  // Locks the Lager before looking for the group, so two offers ending at once don't each make one.
  await nextVersion(tx, stamp, offer.campaign);
  const [group] = await tx.rows<{ id: string }>(
    "SELECT id FROM lager_groups WHERE campaign_id = ? AND kind = 'place' ORDER BY position, id LIMIT 1",
    [offer.campaign],
  );
  const groupId = group?.id ?? randomUUID();
  const ops: object[] = group ? [] : [{ op: 'addGroup', id: groupId, name: NEW_GROUP_NAME, kind: 'place' }];
  ops.push({
    op: 'add',
    id: randomUUID(),
    group: groupId,
    name,
    count: 1,
    place,
    note: (await noteFits(tx, offer.note, offer.campaign)) ? offer.note : '',
    rarity: offer.rarity,
  });
  await applyOps(tx, ops, stamp, offer.campaign);
}

/** Writes what the replies lead to now, and puts the item in the Lager when the offer (`before`) ended there. */
async function settleOffer(
  context: Context,
  tx: Queries,
  before: Offer,
  taken?: { by: number; place: string; name: string },
): Promise<void> {
  await applySettled(context, tx, await oneOffer(tx, before.id));
  const after = await oneOffer(tx, before.id);
  if (after.state === before.state) return;
  if (after.state === 'lager') {
    const [campaign] = await tx.rows<{ gm_player_id: number | null }>(
      'SELECT gm_player_id FROM campaigns WHERE id = ?',
      [after.campaign],
    );
    await toLager(context, tx, after, campaign?.gm_player_id ?? null);
  }
  if (after.state === 'taken' && taken)
    await toLager(context, tx, after, taken.by, taken.place, taken.name || after.name);
}

/**
 * The offers of these campaigns that are still running, once `leave` took players out. Whoever no longer plays in the
 * campaign is no longer asked, or their open answer would hold up everyone else for good. An item they won and didn't
 * put into a character yet goes back to the game master: it stays won, by nobody, until they send it to the Lager or
 * take it back. In the admin page's transaction (admin.ts).
 */
export async function withoutLeavers(
  context: Context,
  tx: Queries,
  campaigns: readonly number[],
  leave: () => Promise<void>,
): Promise<void> {
  const waiting = campaigns.length
    ? await tx.rows<{ id: number }>(
        `SELECT id FROM offers WHERE state IN ('open', 'contested', 'rolling', 'won')
           AND campaign_id IN (${campaigns.map(() => '?').join(', ')}) ORDER BY id FOR UPDATE`,
        campaigns,
      )
    : [];
  await leave();
  await waiting.reduce<Promise<void>>(async (earlier, { id }) => {
    await earlier;
    const before = await oneOffer(tx, id);
    // Read before their reply goes: the winner by id, as a removed player has no name any more.
    const [row] = await tx.rows<{ winner_player_id: number | null }>(
      'SELECT winner_player_id FROM offers WHERE id = ?',
      [id],
    );
    const winner = row?.winner_player_id ?? null;
    if (winner !== null && !(await isIn(tx, before.campaign, winner))) {
      await tx.change('UPDATE offers SET winner_player_id = NULL, updated = ? WHERE id = ?', [context.now, id]);
    }
    await tx.change(
      `DELETE FROM offer_replies WHERE offer_id = ? AND player_id NOT IN
         (SELECT player_id FROM campaign_players WHERE campaign_id = ?)`,
      [id, before.campaign],
    );
    await settleOffer(context, tx, before);
  }, Promise.resolve());
}

/** Runs a change on one offer under its row lock, settles it, and puts the item in the Lager when it ended there. */
async function change(
  context: Context,
  id: number,
  work: (tx: Queries, offer: Offer) => Promise<void>,
  taken?: { by: number; place: string; name: string },
): Promise<Offer> {
  await context.db.transaction(async (tx) => {
    const before = await oneOffer(tx, id, true);
    await work(tx, before);
    await settleOffer(context, tx, before, taken);
  });
  return oneOffer(context.db, id);
}

function offerId(value: string | undefined): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new Refusal(BAD_REQUEST, 'bad id');
  return id;
}

/** POST /offers/:id/answer {want}: an asked player's Want or Pass, which they may change while the offer is open. */
export function answerOffer(context: Context, device: Device, id: string | undefined, body: Record<string, unknown>) {
  if (typeof body.want !== 'boolean') throw new Refusal(BAD_REQUEST, 'bad answer');
  const answer: OfferAnswer = body.want ? 'want' : 'pass';
  return change(context, offerId(id), async (tx, offer) => {
    if (offer.state !== 'open') throw new Refusal(CONFLICT, 'not open');
    const { affected } = await tx.change('UPDATE offer_replies SET answer = ? WHERE offer_id = ? AND player_id = ?', [
      answer,
      offer.id,
      device.playerId,
    ]);
    if (!affected) throw new Refusal(FORBIDDEN, 'not asked');
  });
}

/** POST /offers/:id/roll: a player in the roll-off rolls; the d20 is rolled here. Once per round. */
export function rollOffer(context: Context, device: Device, id: string | undefined) {
  return change(context, offerId(id), async (tx, offer) => {
    if (offer.state !== 'rolling') throw new Refusal(CONFLICT, 'not rolling');
    const { affected } = await tx.change(
      'UPDATE offer_replies SET roll = ? WHERE offer_id = ? AND player_id = ? AND rolling = 1 AND roll IS NULL',
      [randomInt(1, ROLL_SIDES + 1), offer.id, device.playerId],
    );
    if (!affected) throw new Refusal(CONFLICT, 'not rolling');
  });
}

/**
 * POST /offers/:id/decide {winner} | {roll: true} | {lager: true} | {cancel: true}: the game master picks a winner
 * (any of those asked, whatever they answered), starts a roll-off among those who want it, sends it to the
 * Lager, or takes the offer back. While it is open, contested or rolling; the last two also once it is won, as the
 * winner may never put it into a character (no free row, written in by hand, gone home). A roll-off that is on
 * already stays as it is.
 */
export function decideOffer(context: Context, device: Device, id: string | undefined, body: Record<string, unknown>) {
  return change(context, offerId(id), async (tx, offer) => {
    if (!(await leads(tx, offer.campaign, device.playerId))) throw new Refusal(FORBIDDEN, 'not the game master');
    const ends = body.lager === true || body.cancel === true;
    const waits = ['open', 'contested', 'rolling'].includes(offer.state);
    if (!waits && !(offer.state === 'won' && ends)) throw new Refusal(CONFLICT, 'decided');
    const set = (state: OfferState, winner: number | null) =>
      tx.change('UPDATE offers SET state = ?, winner_player_id = ?, updated = ? WHERE id = ?', [
        state,
        winner,
        context.now,
        offer.id,
      ]);
    if (typeof body.winner === 'string') {
      const reply = offer.replies.find((entry) => entry.player === body.winner);
      if (!reply) throw new Refusal(BAD_REQUEST, 'bad player');
      return void (await set('won', await playerId(tx, reply.player)));
    }
    if (body.roll === true) {
      // Asked again: the answer to the first request got lost, or another device still showed the button. Starting
      // over would throw away the rolls made since, and bring back those who are out after a tie.
      if (offer.state === 'rolling') return;
      const wants = offer.replies.filter((entry) => entry.answer === 'want');
      if (wants.length < ROLL_OFF_MIN) throw new Refusal(CONFLICT, 'nothing to roll for');
      await tx.change("UPDATE offer_replies SET roll = NULL, rolling = (answer <=> 'want') WHERE offer_id = ?", [
        offer.id,
      ]);
      return void (await set('rolling', null));
    }
    if (body.lager === true) return void (await set('lager', null));
    if (body.cancel === true) return void (await set('cancelled', null));
    throw new Refusal(BAD_REQUEST, 'bad decision');
  });
}

/**
 * POST /offers/:id/taken {place, name?}: the winner put the item into a character, named `place`; the Lager lists it
 * with them, by the name the sheet gave it (`name`, MPMB may have named a version). Once: a second one is refused.
 */
export function takeOffer(context: Context, device: Device, id: string | undefined, body: Record<string, unknown>) {
  const place = textOf(body.place, LAGER_LIMITS.place, 'place', true);
  const name = body.name === undefined ? '' : textOf(body.name, LAGER_LIMITS.itemName, 'name', false);
  return change(
    context,
    offerId(id),
    async (tx, offer) => {
      if (offer.state !== 'won' || (await playerId(tx, offer.winner ?? '')) !== device.playerId) {
        throw new Refusal(CONFLICT, 'not yours');
      }
      if (!(await isIn(tx, offer.campaign, device.playerId))) throw new Refusal(CONFLICT, 'not yours');
      await tx.change("UPDATE offers SET state = 'taken', updated = ? WHERE id = ?", [context.now, offer.id]);
    },
    { by: device.playerId, place, name },
  );
}
