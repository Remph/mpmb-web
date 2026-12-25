// How the start page's slabs share their rows. The big one (the character played last) takes the room of two.
import { BREAKPOINTS } from '../breakpoints.ts';

/**
 * How a player wants the slabs: `least` is the width a slab gets before a row holds one fewer (a long name still fits
 * beside the slant), `most` how many a row ever holds.
 */
export const BIG_TILES = { least: 255, most: 4 } as const;
export const SMALL_TILES = { least: 155, most: 8 } as const;
type Tiles = typeof BIG_TILES | typeof SMALL_TILES;

/** How many slabs of the plain size fit side by side on a page this wide; on a phone big ones lie below each other. */
function slabsPerRow(width: number, tiles: Tiles): number {
  if (tiles === BIG_TILES && width < BREAKPOINTS.phone) return 1;
  return Math.min(tiles.most, Math.max(2, Math.floor(width / tiles.least)));
}

/** Items in rows of at most `perRow`, as even as they go: five in rows of four are 3 and 2, not 4 and 1. */
function evenRows<T>(items: readonly T[], perRow: number): T[][] {
  const rows = Math.ceil(items.length / perRow);
  const short = Math.floor(items.length / rows);
  const longer = items.length % rows;
  return Array.from({ length: rows }, (_, i) => {
    const start = i * short + Math.min(i, longer);
    return items.slice(start, start + short + (i < longer ? 1 : 0));
  });
}

/**
 * The rows on a page this wide, in the order of the list. `big`: the first counts as two. One slab left over joins the
 * first row where it fits, or takes the last of that row along to the next, rather than filling a row alone.
 */
export function slabRows<T>(items: readonly T[], width: number, big: boolean, tiles: Tiles = BIG_TILES): T[][] {
  if (!items.length) return [];
  const perRow = slabsPerRow(width, tiles);
  if (perRow === 1) return [[...items]];
  if (!big) return evenRows(items, perRow);
  const first = perRow - 1;
  const fitsWhole = width >= (items.length + 1) * tiles.least;
  if (items.length <= first || (items.length === first + 1 && fitsWhole)) return [[...items]];
  const lead = items.length === first + 1 ? Math.max(1, first - 1) : first;
  return [items.slice(0, lead), ...evenRows(items.slice(lead), perRow)];
}
