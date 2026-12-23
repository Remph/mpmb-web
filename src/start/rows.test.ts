import { describe, expect, it } from 'vitest';
import { slabRows } from './rows.ts';

const list = (count: number) => Array.from({ length: count }, (_, i) => i);
const sizes = (count: number, width: number, big: boolean) => slabRows(list(count), width, big).map((r) => r.length);
const LAPTOP = 1312;
const IPAD_ACROSS = 1180;
const SMALL_LAPTOP = 1024;
const IPAD_UPRIGHT = 820;

describe('slabRows', () => {
  it('has no rows without characters', () => {
    expect(slabRows([], LAPTOP, true)).toEqual([]);
  });

  it('keeps the order of the list and loses nobody, whatever the size', () => {
    for (const count of list(15))
      for (const width of [320, 699, 700, 768, IPAD_UPRIGHT, SMALL_LAPTOP, IPAD_ACROSS, LAPTOP])
        for (const big of [true, false]) expect(slabRows(list(count), width, big).flat()).toEqual(list(count));
  });

  it('is one column on phones', () => {
    expect(sizes(6, 390, true)).toEqual([6]);
    expect(sizes(6, 699, false)).toEqual([6]);
  });

  it('gives the big one the room of two', () => {
    expect(sizes(3, LAPTOP, true)).toEqual([3]);
    expect(sizes(7, LAPTOP, true)).toEqual([3, 4]);
    expect(sizes(7, IPAD_UPRIGHT, true)).toEqual([2, 3, 2]);
  });

  it('leaves no slab alone in the second row', () => {
    expect(sizes(4, LAPTOP, true)).toEqual([4]);
    // Four beside the big one would be too narrow here.
    expect(sizes(4, IPAD_ACROSS, true)).toEqual([2, 2]);
    expect(sizes(4, SMALL_LAPTOP, true)).toEqual([2, 2]);
    expect(sizes(3, IPAD_UPRIGHT, true)).toEqual([1, 2]);
    expect(sizes(5, LAPTOP, false)).toEqual([3, 2]);
    expect(sizes(4, IPAD_UPRIGHT, false)).toEqual([2, 2]);
  });

  it('never makes a slab narrower than a long name needs', () => {
    for (const count of list(15))
      for (const width of [768, IPAD_UPRIGHT, SMALL_LAPTOP, IPAD_ACROSS, LAPTOP])
        for (const big of [true, false])
          slabRows(list(count), width, big).forEach((row, i) =>
            expect(width / (row.length + Number(big && i === 0 && row.length > 1))).toBeGreaterThanOrEqual(255),
          );
  });
});
