// The loot pile to the Lager: which group, counting up a material of the same name, coins to the gold.
/* eslint-disable ts-patterns/no-magic-numbers -- counts and gold of the test Lager */
import { describe, expect, it } from 'vitest';
import { applyOps, EMPTY_LAGER } from '../lager/lager.ts';
import type { OfferStore } from '../offers/offers.svelte.ts';
import type { Offer } from '../offers/protocol.ts';
import type { Loot } from './encounter.ts';
import { hasNoOwner, isFree, lootOps, offerOf } from './loot.ts';

const lager = applyOps(
  EMPTY_LAGER,
  [
    { op: 'addGroup', id: 'g-magic', name: 'Magic items', kind: 'place' },
    { op: 'addGroup', id: 'g-mat', name: 'Materials', kind: 'count' },
    { op: 'add', id: 'flour', group: 'g-mat', name: 'Flour', count: 2, place: '', note: '' },
  ],
  'Ana',
  0,
);
const row = (kind: Loot['kind'], name: string, count: number): Loot => ({
  id: 'x',
  name,
  kind,
  count,
  source: '',
  sent: false,
});
const ids = () => 'new-id';

describe('loot to the Lager', () => {
  it('puts a magic item into the first group with places, in the Lager', () => {
    expect(lootOps(row('magic', 'Potion of Healing', 1), lager, 'Ambush', ids)).toEqual({
      ops: [
        {
          op: 'add',
          id: 'new-id',
          group: 'g-magic',
          name: 'Potion of Healing',
          count: 1,
          place: 'Lager',
          note: 'Ambush',
        },
      ],
      group: 'Magic items',
    });
  });

  it('counts up a material of the same name, and adds a new one', () => {
    expect(lootOps(row('material', ' flour', 3), lager, '', ids)?.ops).toEqual([{ op: 'count', id: 'flour', by: 3 }]);
    expect(lootOps(row('material', 'Iron Ore', 2), lager, '', ids)?.ops[0]).toMatchObject({
      op: 'add',
      group: 'g-mat',
    });
  });

  it('turns coins into gold, in copper', () => {
    expect(lootOps(row('coins', 'Gold', 7), lager, '', ids)).toEqual({ ops: [{ op: 'gold', by: 700 }], group: null });
  });

  it('says when the Lager has no group for it', () => {
    expect(lootOps(row('magic', 'Wand', 1), EMPTY_LAGER, '', ids)).toBeNull();
  });
});

describe('a loot row and its hand-out', () => {
  const offers = (state: Offer['state']) => ({
    find: (id: number) => (id === 7 ? ({ id, state } as Offer) : undefined),
  });
  const bell = row('magic', 'Bell Clapper', 1);

  it('is free until it is sent or handed out', () => {
    expect(isFree(bell, offers('open'))).toBe(true);
    expect(isFree({ ...bell, sent: true }, null)).toBe(false);
    expect(isFree({ ...bell, offer: 7 }, offers('open'))).toBe(false);
    expect(isFree({ ...bell, offer: 7 }, offers('lager'))).toBe(false);
  });

  it('is free again once the hand-out was taken back', () => {
    expect(isFree({ ...bell, offer: 7 }, offers('cancelled'))).toBe(true);
  });

  it('has gone when the service no longer lists its hand-out', () => {
    expect(offerOf({ ...bell, offer: 8 }, offers('open'))).toBe('gone');
    expect(offerOf({ ...bell, offer: 8 }, null)).toBe('gone');
    expect(isFree({ ...bell, offer: 8 }, offers('open'))).toBe(false);
  });

  it('outlives its fight until someone has it', () => {
    const handed = { ...bell, offer: 7 };
    const said = (state: Offer['state'], winner: string | null = null, status: OfferStore['status'] = 'ready') => ({
      find: (id: number) => (id === 7 ? ({ id, state, winner } as Offer) : undefined),
      status,
    });
    expect(hasNoOwner(bell, null)).toBe(true);
    expect(hasNoOwner({ ...bell, sent: true }, null)).toBe(false);
    const waiting: Offer['state'][] = ['open', 'contested', 'rolling', 'cancelled'];
    expect(waiting.filter((state) => !hasNoOwner(handed, said(state)))).toEqual([]);
    expect(hasNoOwner(handed, said('won', 'Bram'))).toBe(false);
    // Its winner left the table: it is back with the game master.
    expect(hasNoOwner(handed, said('won'))).toBe(true);
    expect(hasNoOwner(handed, said('taken', 'Bram'))).toBe(false);
    expect(hasNoOwner(handed, said('lager'))).toBe(false);
    // Unknown means over only once the service was asked.
    expect(hasNoOwner({ ...bell, offer: 8 }, said('open'))).toBe(false);
    expect(hasNoOwner({ ...bell, offer: 8 }, said('open', null, 'offline'))).toBe(true);
    expect(hasNoOwner({ ...bell, offer: 8 }, null)).toBe(true);
  });
});
