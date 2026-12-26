import { describe, expect, test } from 'vitest';
import type { ListedMagicItem } from '../engine/magic-item-text.ts';
import { findItem, readItems } from './items.ts';

const listed = (name: string, added = false, more: Partial<ListedMagicItem> = {}): ListedMagicItem => ({
  name,
  added,
  choices: [],
  versions: {},
  version: null,
  ...more,
});

describe('what the engine answers', () => {
  test('passes as it is when the items are as MPMB has them', () => {
    const lamp = listed('Lamp', true, {
      type: 'Wondrous Item',
      rarity: 'rare',
      attunement: false,
      descriptionFull: [
        'A lamp.',
        [
          ['d6', 'Light'],
          ['1', 'Out'],
        ],
      ],
      choices: ['Lit'],
      versions: { Lit: { name: 'Lit Lamp', attunement: true } },
    });
    expect(readItems({ items: [lamp, listed('Rod')], broken: ['b'] })).toEqual({
      items: [lamp, listed('Rod')],
      spells: [],
      broken: ['b'],
    });
  });

  test('leaves out an item without a name in letters, and keeps the others', () => {
    const good = listed('Lamp');
    const odd = [{ ...good, name: 5 }, { ...good, name: undefined }, { ...good, name: '  ' }, null, 'Lamp', [good]];
    expect(readItems({ items: [...odd, good], broken: [] }).items).toEqual([good]);
  });

  test('takes only the fields that are what they should be', () => {
    const item = {
      name: 'Lamp',
      added: 'yes',
      type: 3,
      rarity: null,
      attunement: 'maybe',
      description: ['x'],
      descriptionFull: ['A lamp.', 7, [['a', 1]], [['b']]],
      choices: ['Lit', 'Lit', 4, 'constructor'],
      versions: { Lit: 'odd' },
      version: 'Lit',
    };
    expect(readItems({ items: [item], broken: 'all' })).toEqual({
      items: [
        listed('Lamp', false, {
          descriptionFull: ['A lamp.', [['b']]],
          choices: ['Lit', 'constructor'],
          versions: { Lit: {}, constructor: {} },
        }),
      ],
      spells: [],
      broken: [],
    });
    expect(readItems({ items: [{ name: 'Rod', choices: 'many', versions: [] }] }).items).toEqual([listed('Rod')]);
  });

  test('of two with the same name the first counts, a script’s beside one of MPMB’s', () => {
    const items = [
      listed('Lamp', false, { type: 'first' }),
      listed('Lamp', false, { type: 'second' }),
      listed('Lamp', true),
    ];
    expect(readItems({ items }).items).toEqual([items[0], items[2]]);
  });

  test.each([undefined, null, 'items', [], {}, { items: 'many' }, { items: { 0: listed('Lamp') } }])(
    'is refused when it is no list of items: %j',
    (answer) => expect(() => readItems(answer)).toThrow('no list of items'),
  );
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
