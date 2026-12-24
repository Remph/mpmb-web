// The fight's loot pile to the group's Lager, with the Lager's own ops, so the sync service needs no
// change. Magic items go to the first group that keeps a place per item, materials to the
// first group with counts (counting up a row of the same name), coins to the gold. And how a row's hand-out stands.
import { COPPER_PER_GOLD, IN_LAGER, sameItem, type Lager, type Op } from '../lager/lager.ts';
import type { OfferStore } from '../offers/offers.svelte.ts';
import type { Offer } from '../offers/protocol.ts';
import type { Loot } from './encounter.ts';

export interface LootSend {
  ops: Op[];
  /** The group's name it lands in, or null for the gold. */
  group: string | null;
}

/** The ops that put one loot row into the Lager, or null when the Lager has no group for it yet. */
export function lootOps(row: Loot, lager: Lager, note: string, newId: () => string): LootSend | null {
  if (row.kind === 'coins') return { ops: [{ op: 'gold', by: row.count * COPPER_PER_GOLD }], group: null };
  const kind = row.kind === 'magic' ? 'place' : 'count';
  const group = lager.groups.find((g) => g.kind === kind);
  if (!group) return null;
  const same = kind === 'count' ? sameItem(lager, group.id, row.name) : null;
  if (same) return { ops: [{ op: 'count', id: same.id, by: row.count }], group: group.name };
  const place = kind === 'place' ? IN_LAGER : '';
  return {
    ops: [{ op: 'add', id: newId(), group: group.id, name: row.name, count: row.count, place, note }],
    group: group.name,
  };
}

/**
 * A row's hand-out, while it counts: one taken back leaves the row free again. 'gone': the service no longer lists it
 * (it ended over an hour ago).
 */
export function offerOf(row: Loot, offers: Pick<OfferStore, 'find'> | null): Offer | 'gone' | null {
  if (row.offer === undefined) return null;
  const offer = offers?.find(row.offer);
  if (!offer) return 'gone';
  return offer.state === 'cancelled' ? null : offer;
}

/**
 * Whether a row has no owner yet, so that it outlives its fight: free, or handed out with the answers still to come. A
 * hand-out that the service hasn't been asked about counts as such: "gone" only means over once it has answered.
 */
export function hasNoOwner(row: Loot, offers: Pick<OfferStore, 'find' | 'status'> | null): boolean {
  if (row.sent) return false;
  const offer = offerOf(row, offers);
  if (offer === null) return true;
  if (offer === 'gone') return offers?.status !== 'ready';
  return offer.state !== 'taken' && offer.state !== 'lager' && (offer.state !== 'won' || offer.winner === null);
}

/** Still in the pile: neither in the Lager nor handed out. */
export const isFree = (row: Loot, offers: Pick<OfferStore, 'find'> | null): boolean =>
  !row.sent && offerOf(row, offers) === null;
