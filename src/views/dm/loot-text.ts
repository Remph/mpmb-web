// How a loot row reads: in the pile, and where the end of a fight names what is still in it.
import type { Loot } from '../../dm/encounter.ts';
import type { DmTexts } from '../../dm/texts.ts';

export const lootText = (row: Pick<Loot, 'kind' | 'name' | 'count'>, d: DmTexts): string => {
  if (row.kind === 'coins') return `${row.count} ${d.gold}`;
  return row.count > 1 ? `${row.name} × ${row.count}` : row.name;
};
