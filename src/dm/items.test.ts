import { describe, expect, test } from 'vitest';
import type { ListedMagicItem } from '../engine/magic-item-text.ts';
import { findItem } from './items.ts';

const listed = (name: string, added = false, more: Partial<ListedMagicItem> = {}): ListedMagicItem => ({
  name,
  added,
  choices: [],
  versions: {},
  version: null,
  ...more,
});

describe('findItem', () => {
  const lamp = listed("Ann's Lamp");

  test.each(["Ann's Lamp", 'Ann’s Lamp', "  ann's   LAMP ", 'Ann`s Lamp'])('as typed on any keyboard: %s', (typed) =>
    expect(findItem([lamp], typed)).toBe(lamp),
  );

  test.each(['', '  ', 'Lamp', "Ann's Lamps"])('not by another name: "%s"', (typed) =>
    expect(findItem([lamp], typed)).toBeNull(),
  );

  test("a script's item comes before MPMB's own of that name", () => {
    const own = listed('Lamp', true);
    expect(findItem([listed('Lamp'), own], 'lamp')).toBe(own);
  });

  test("an item of that name comes before another one's version", () => {
    const versions = listed('Rod', true, { choices: ['Long'], versions: { Long: { name: 'Lamp' } } });
    const lamps = listed('Lamp');
    expect(findItem([versions, lamps], 'Lamp')).toBe(lamps);
    expect(findItem([versions], 'Lamp')).toEqual({ ...versions, version: 'Long' });
  });
});
