/* eslint-disable ts-patterns/no-magic-numbers -- rows and counts are the test data */
// Take and Store between the open character's sheet and the Lager (take-store.ts). Made-up names only.
import { describe, expect, test } from 'vitest';
import type { GearItem, Inventory, MagicItem } from '../play/read.ts';
import type { FieldView, FieldViews } from '../worker/views.ts';
import { applyOps, EMPTY_LAGER, type Lager, type Op } from './lager.ts';
import {
  afterTake,
  carriedBy,
  landing,
  onSheet,
  storable,
  storeBack,
  storeItems,
  takeItem,
  type StorePick,
} from './take-store.ts';

const NOW = Date.parse('2026-12-21T18:00:00Z');
const NAMES = { magic: 'Magic items', gear: 'Gear' };
const view = (value: string): FieldView => ({ type: 'Tx', value, flags: 0, widgets: [], style: {} });

function lagerOf(ops: Op[]): Lager {
  return applyOps(EMPTY_LAGER, ops, 'Anna', NOW);
}

const STOCKED = lagerOf([
  { op: 'addGroup', id: 'm', name: 'Magic items', kind: 'place' },
  { op: 'addGroup', id: 'c', name: 'Materials', kind: 'count' },
  { op: 'add', id: 'cloak', group: 'm', name: 'Cloak of Protection', count: 1, place: 'Lager', note: '' },
  { op: 'add', id: 'wand', group: 'm', name: 'Wand of Magic Missiles', count: 1, place: 'Anna', note: '' },
  { op: 'add', id: 'rope', group: 'c', name: 'Rope, hempen (50 ft)', count: 2, place: '', note: '' },
]);

const magic = (row: number, name: string): MagicItem => ({
  row,
  name,
  attuned: false,
  attunable: false,
  rarity: 'uncommon',
  description: 'Shoots darts.',
});

const gear = (row: number, name: string, amount: number | null): GearItem => ({
  list: 'gear',
  row,
  nameField: `Adventuring Gear Row ${row}`,
  amountField: `Adventuring Gear Amount ${row}`,
  locationField: `Adventuring Gear Location.Row ${row}`,
  weightField: `Adventuring Gear Weight ${row}`,
  button: `Adventuring Gear Button ${row}`,
  name,
  amount,
  weight: '',
  weightValue: '',
  location: '',
});

const item = (id: string) => STOCKED.items.find((entry) => entry.id === id)!;

describe('take', () => {
  test('goes into the first free magic item row, and the Lager lists it with the character', () => {
    const fields: FieldViews = {
      'Extra.Magic Item 1': view('Ring of Warmth'),
      'Extra.Magic Item 2': view(''),
      'Extra.Magic Item 3': view(''),
    };
    expect(takeItem(item('cloak'), fields, 'Anna')).toEqual({
      ops: [{ op: 'set', id: 'cloak', place: 'Anna' }],
      steps: [{ edit: 'Extra.Magic Item 2', text: 'Cloak of Protection', cancelable: true }],
      taken: { item: item('cloak'), row: 2 },
    });
  });

  test('a full sheet takes nothing', () => {
    expect(takeItem(item('cloak'), { 'Extra.Magic Item 1': view('Ring of Warmth') }, 'Anna')).toBeNull();
  });

  test('a place matches the character however it was typed', () => {
    expect(carriedBy({ ...item('wand'), place: ' anna ' }, 'Anna')).toBe(true);
    expect(carriedBy(item('cloak'), 'Anna')).toBe(false);
    expect(carriedBy(item('cloak'), '')).toBe(false);
  });

  test('a name longer than the Lager keeps places is still the same character', () => {
    const long = 'Anna '.repeat(30);
    const move = takeItem(item('cloak'), { 'Extra.Magic Item 1': view('') }, long)!;
    expect(carriedBy(applyOps(STOCKED, move.ops, 'Anna', NOW).items[0]!, long)).toBe(true);
  });
});

describe('after a take, the Lager follows the sheet', () => {
  const wand = { ...item('wand'), place: 'Bram' };
  const taken = { item: wand, row: 1 };

  test('MPMB refused the item (the row is empty): back to where it was', () => {
    const fields = { 'Extra.Magic Item 1': view('') };
    expect(afterTake(taken, fields, STOCKED, 'Anna')).toEqual([{ op: 'set', id: 'wand', place: 'Bram' }]);
    const stored = { item: { ...wand, place: '' }, row: 1 };
    expect(afterTake(stored, fields, STOCKED, 'Anna')).toEqual([{ op: 'set', id: 'wand', place: 'Lager' }]);
  });

  test('MPMB named the item after the picked version: so does the Lager, and Store finds it again', () => {
    const fields = { 'Extra.Magic Item 1': view('Wand of Magic Missiles (blue)') };
    const ops = afterTake(taken, fields, STOCKED, 'Anna');
    expect(ops).toEqual([{ op: 'set', id: 'wand', name: 'Wand of Magic Missiles (blue)' }]);
    const after = applyOps(STOCKED, ops, 'Anna', NOW);
    const inventory = { magicItems: [magic(1, 'Wand of Magic Missiles (blue)')] } as unknown as Inventory;
    expect(onSheet(after.items[1]!, inventory)?.row).toBe(1);
  });

  test('nothing to follow: the same name, or the item went elsewhere meanwhile', () => {
    const same = { 'Extra.Magic Item 1': view('wand of magic missiles') };
    expect(afterTake(taken, same, STOCKED, 'Anna')).toEqual([]);
    const moved = applyOps(STOCKED, [{ op: 'set', id: 'wand', place: 'Lager' }], 'Anna', NOW);
    expect(afterTake(taken, { 'Extra.Magic Item 1': view('') }, moved, 'Anna')).toEqual([]);
  });
});

/** The steps that leave a magic item row as MPMB's blank sheet has it. */
const emptied = (row: number) => [
  { edit: `Extra.Magic Item ${row}`, text: '' },
  { edit: `Extra.Magic Item Description ${row}`, text: '' },
  { edit: `Extra.Magic Item Note ${row}`, text: '' },
  { edit: `Extra.Magic Item Weight ${row}`, text: '0' },
];

describe('store', () => {
  test('a magic item the Lager lists with the character goes back; a new one joins the magic items', () => {
    const picks: StorePick[] = [
      { kind: 'magic', item: magic(1, 'Wand of Magic Missiles') },
      { kind: 'magic', item: magic(2, 'Bag of Holding') },
    ];
    let n = 0;
    const { ops, steps } = storeItems(picks, STOCKED, 'Anna', NAMES, () => `new-${n++}`);
    expect(ops).toEqual([
      { op: 'set', id: 'wand', place: 'Lager' },
      {
        op: 'add',
        id: 'new-0',
        group: 'm',
        name: 'Bag of Holding',
        count: 1,
        place: 'Lager',
        note: 'Shoots darts.',
        rarity: 'uncommon',
      },
    ]);
    expect(steps).toEqual([...emptied(1), ...emptied(2)]);
  });

  test('two of one name on the sheet, one in the Lager: the second is a new entry, not lost', () => {
    const picks: StorePick[] = [
      { kind: 'magic', item: magic(1, 'Wand of Magic Missiles') },
      { kind: 'magic', item: magic(2, 'Wand of Magic Missiles') },
    ];
    const { ops } = storeItems(picks, STOCKED, 'Anna', NAMES, () => 'new');
    const after = applyOps(STOCKED, ops, 'Anna', NOW);
    const wands = after.items.filter((entry) => entry.name === 'Wand of Magic Missiles');
    expect(wands.map((entry) => [entry.id, entry.place])).toEqual([
      ['wand', 'Lager'],
      ['new', 'Lager'],
    ]);
  });

  test('from the item itself: this entry goes back, and only its own row leaves the sheet', () => {
    const inventory = {
      magicItems: [magic(1, 'Bag of Holding'), { ...magic(2, 'wand of magic missiles '), attuned: true }],
    } as unknown as Inventory;
    expect(storeBack(item('wand'), inventory)).toEqual({
      ops: [{ op: 'set', id: 'wand', place: 'Lager' }],
      steps: [{ click: 'Extra.Magic Item Attuned 2' }, ...emptied(2)],
    });
    // Listed with the character by hand, under a name the sheet doesn't have: only the Lager changes.
    expect(storeBack(item('cloak'), inventory).steps).toEqual([]);
  });

  test("a new entry's note has line breaks the Lager can show", () => {
    const pick: StorePick = { kind: 'magic', item: { ...magic(1, 'Odd Lantern'), description: 'Glows.\rHums.' } };
    const { ops } = storeItems([pick], STOCKED, 'Anna', NAMES, () => 'new');
    expect(ops[0]).toMatchObject({ op: 'add', note: 'Glows.\nHums.' });
  });

  test('gear counts up a material of the same name, else is new; a row without a count is one', () => {
    const picks: StorePick[] = [
      { kind: 'gear', item: gear(1, 'rope, hempen (50 ft)', 3) },
      { kind: 'gear', item: gear(2, 'Torch', null) },
    ];
    let n = 0;
    const { ops, steps } = storeItems(picks, STOCKED, 'Anna', NAMES, () => `new-${n++}`);
    expect(ops).toEqual([
      { op: 'count', id: 'rope', by: 3 },
      { op: 'add', id: 'new-0', group: 'c', name: 'Torch', count: 1, place: '', note: '' },
    ]);
    expect(steps).toHaveLength(8);
    expect(steps[0]).toEqual({ edit: 'Adventuring Gear Row 1', text: '' });
  });

  test('two gear rows of one name become one material, in whole numbers', () => {
    const picks: StorePick[] = [
      { kind: 'gear', item: gear(1, 'Torch', 5) },
      { kind: 'gear', item: gear(2, 'torch', 1.5) },
    ];
    const { ops } = storeItems(picks, STOCKED, 'Anna', NAMES, () => 'new');
    const after = applyOps(STOCKED, ops, 'Anna', NOW);
    expect(after.items.slice(STOCKED.items.length).map((entry) => [entry.name, entry.count])).toEqual([['Torch', 7]]);
  });

  test('an empty Lager gets one group of each kind it needs, made once', () => {
    const picks: StorePick[] = [
      { kind: 'gear', item: gear(1, 'Torch', 5) },
      { kind: 'gear', item: gear(2, 'Chalk', 1) },
      { kind: 'magic', item: magic(1, 'Bag of Holding') },
    ];
    let n = 0;
    const { ops } = storeItems(picks, EMPTY_LAGER, 'Anna', NAMES, () => `id-${n++}`);
    expect(ops.filter((op) => op.op === 'addGroup')).toEqual([
      { op: 'addGroup', id: 'id-0', name: 'Gear', kind: 'count' },
      { op: 'addGroup', id: 'id-3', name: 'Magic items', kind: 'place' },
    ]);
    const after = applyOps(EMPTY_LAGER, ops, 'Anna', NOW);
    expect(after.items.map((entry) => [entry.name, entry.count])).toEqual([
      ['Torch', 5],
      ['Chalk', 1],
      ['Bag of Holding', 1],
    ]);
  });

  test("a magic item another character carries isn't taken from them: a new entry", () => {
    expect(landing({ kind: 'magic', item: magic(1, 'Wand of Magic Missiles') }, STOCKED, 'Bram')).toEqual({
      group: 'm',
    });
  });

  test('only gear rows with a name and something left are offered', () => {
    const inventory = {
      magicItems: [magic(1, 'Bag of Holding')],
      gear: [gear(1, 'Torch', 1), gear(2, '  ', null), gear(3, 'Chalk', 0)],
      freeRow: { gear: 3, extra: null },
      coins: [],
    } as unknown as Inventory;
    expect(storable(inventory).map((pick) => pick.item.name)).toEqual(['Bag of Holding', 'Torch']);
  });
});
