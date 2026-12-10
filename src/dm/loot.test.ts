// The loot pile to the Lager: which group, counting up a material of the same name, coins to the gold.
/* eslint-disable ts-patterns/no-magic-numbers -- counts and gold of the test Lager */
import { describe, expect, it } from 'vitest';
import { applyOps, EMPTY_LAGER } from '../lager/lager.ts';
import type { Loot } from './encounter.ts';
import { lootOps } from './loot.ts';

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
