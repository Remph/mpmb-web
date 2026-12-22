// Storing a magic item in the Lager empties its row on MPMB's sheet (src/lager/take-store.ts), with the real engine:
// MPMB clears what it wrote for an item it knows, but leaves the text of one typed by hand, which then showed under
// the next item in that row.
import { expect, test } from 'vitest';
import type { Engine } from '../src/engine/engine.ts';
import { blankSheet } from '../src/engine/sheet.ts';
import type { LagerItem } from '../src/lager/lager.ts';
import { storeBack } from '../src/lager/take-store.ts';
import { readInventory } from '../src/play/read.ts';
import type { FieldViews } from '../src/worker/views.ts';
import { openSheet } from './characters.ts';

const PARTS = ['', 'Note ', 'Description ', 'Weight ', 'Attuned '];
const rowOf = (engine: Engine) => PARTS.map((part) => engine.values()[`Extra.Magic Item ${part}1`]);
/** The fields as the page gets them, as far as readInventory needs them. */
const views = (engine: Engine): FieldViews =>
  Object.fromEntries(
    Object.entries(engine.values()).map(([name, value]) => [
      name,
      { type: 'Tx', value: String(value), flags: 0, widgets: [], style: {} },
    ]),
  );

test.each([
  ['an item MPMB knows', 'Cloak of Protection', false],
  ['an item typed by hand', 'Odd Lantern', true],
])('storing %s leaves an empty row', (_, name, typed) => {
  const engine = openSheet(blankSheet());
  const blank = rowOf(engine);
  engine.edit('Extra.Magic Item 1', name);
  if (typed) {
    engine.edit('Extra.Magic Item Description 1', 'Glows oddly.');
    engine.edit('Extra.Magic Item Note 1', 'from the cave');
    engine.edit('Extra.Magic Item Weight 1', '3');
    engine.click('Extra.Magic Item Attuned 1');
  }
  const item = { id: 'a', name, place: 'Anna' } as LagerItem;
  const { steps } = storeBack(item, readInventory(views(engine)));
  steps.forEach((step) => ('edit' in step ? engine.edit(step.edit, step.text) : engine.click(step.click)));
  expect(rowOf(engine)).toEqual(blank);
  expect(engine.stats.errors).toEqual([]);
});
