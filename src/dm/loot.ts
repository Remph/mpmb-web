// The fight's loot pile to the group's Lager (M19 PR 1.4), with the Lager's own ops, so the sync service needs no
// change (DM view plan, 2026-11-29). Magic items go to the first group that keeps a place per item, materials to the
// first group with counts (counting up a row of the same name), coins to the gold. Handing out to one player is M20.
import { COPPER_PER_GOLD, IN_LAGER, sameItem, type Lager, type Op } from '../lager/lager.ts';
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
