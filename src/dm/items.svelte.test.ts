/* eslint-disable ts-patterns/no-magic-numbers -- counts and short waits are the test data */
// The game master's add-on scripts and the list read from them, with a stand-in for the engine.
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { ScriptItems } from '../engine/script-items.ts';
import { DmItems } from './items.svelte.ts';
import { ScriptStore, type DmScript } from './script-store.ts';

const named = (name: string, version = 1) => `var iFileName = "${name}";\n// ${version}`;
/** Each script brings one item, named as the script. */
const itemsOf = (scripts: readonly DmScript[]): ScriptItems => ({
  items: scripts.map(({ name }) => ({ name, added: true, choices: [], versions: {}, version: null })),
  broken: [],
});

let factory: IDBFactory;
const open = () => ScriptStore.open(factory);
beforeEach(() => {
  factory = new IDBFactory();
});

const make = (openStore = open) => {
  const read = vi.fn((scripts: readonly DmScript[]) => Promise.resolve(itemsOf(scripts)));
  return { read, items: new DmItems(read, openStore) };
};
const names = (items: DmItems) => items.items?.map((item) => item.name);

describe('the scripts', () => {
  test('stay for the next visit, in the order they were added, and count at once', async () => {
    const { items } = make();
    await items.load();
    expect(await items.add([{ name: 'a.js', text: 'no name in it' }])).toBe(true);
    expect(await items.add([{ name: 'b.js', text: named('Sea Folk.js') }])).toBe(true);
    await items.need();
    expect(names(items)).toEqual(['a.js', 'Sea Folk.js']);

    const next = make();
    await next.items.load();
    expect(next.items.scripts.map((script) => script.name)).toEqual(['a.js', 'Sea Folk.js']);
    expect(next.read).not.toHaveBeenCalled();
    await next.items.remove(next.items.scripts[0]!.id);
    expect((await (await open()).all()).map((script) => script.name)).toEqual(['Sea Folk.js']);
  });

  test('a newer version of a script takes the place of the older one, also when both come at once', async () => {
    const { items } = make();
    await items.add([{ name: 'x', text: named('Sea.js', 1) }]);
    await items.add([
      { name: 'x', text: named('sea.js', 2) },
      { name: 'x', text: named('Sea.js', 3) },
    ]);
    expect(items.scripts.map((script) => script.text)).toEqual([named('Sea.js', 3)]);
    expect(await (await open()).all()).toHaveLength(1);
  });

  test('one added while the database still answers is not forgotten', async () => {
    const { items } = make();
    const loading = items.load();
    const adding = items.add([{ name: 'a.js', text: 'a' }]);
    await Promise.all([loading, adding]);
    expect(items.scripts.map((script) => script.name)).toEqual(['a.js']);
  });

  test('without a database they count until the page closes, and it says so', async () => {
    const { items } = make(() => Promise.reject(new Error('storage is off')));
    await items.load();
    expect(await items.add([{ name: 'a.js', text: 'a' }])).toBe(false);
    await items.need();
    expect(names(items)).toEqual(['a.js']);
  });
});

describe('the list', () => {
  test('is read once, when something first asks for it', async () => {
    const { items, read } = make();
    await items.load();
    expect(read).not.toHaveBeenCalled();
    await Promise.all([items.need(), items.need()]);
    await items.need();
    expect(read).toHaveBeenCalledTimes(1);
    // Coming back to the area reads nothing again.
    await items.load();
    await items.need();
    expect(read).toHaveBeenCalledTimes(1);
  });

  test('a read that a change overtook does not count', async () => {
    const waiting: ((items: ScriptItems) => void)[] = [];
    const items = new DmItems(() => new Promise((resolve) => waiting.push(resolve)), open);
    await items.load();
    const first = items.need();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    await items.add([{ name: 'a.js', text: 'a' }]);
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    waiting[0]!({ items: [], broken: ['old'] });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(items.items).toBeNull();
    expect(items.reading).toBe(true);
    waiting[1]!(itemsOf(items.scripts));
    // Whoever asked before the change gets the list after it.
    await first;
    expect(names(items)).toEqual(['a.js']);
    expect([items.reading, items.broken]).toEqual([false, []]);
  });

  test('scripts another tab changed during a read are read too', async () => {
    const waiting: ((items: ScriptItems) => void)[] = [];
    const items = new DmItems(() => new Promise((resolve) => waiting.push(resolve)), open);
    await items.load();
    const asked = items.need();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    const script = { id: 'b', name: 'b.js', text: 'b', added: '2026-12-23T00:00:00.000Z' };
    await (await open()).change([script]);
    await items.load();
    waiting[0]!(itemsOf([]));
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    waiting[1]!(itemsOf(items.scripts));
    await asked;
    expect(names(items)).toEqual(['b.js']);
    expect(items.reading).toBe(false);
  });

  test('a read that failed says so and can be asked for again', async () => {
    const read = vi.fn((scripts: readonly DmScript[]) => Promise.resolve(itemsOf(scripts)));
    read.mockRejectedValueOnce(new Error('no engine'));
    const items = new DmItems(read, open);
    await items.need();
    expect([items.failed, items.items]).toEqual([true, null]);
    await items.need();
    expect([items.failed, items.items]).toEqual([false, []]);
  });

  test.each([undefined, {}, { items: 'none' }])('an answer that is no list counts as failed: %j', async (answer) => {
    const items = new DmItems(() => Promise.resolve(answer), open);
    await items.need();
    expect([items.failed, items.reading, items.items]).toEqual([true, false, null]);
  });

  test('an odd item among them leaves the others usable', async () => {
    const lamp = { name: 'Lamp', added: true, choices: [], versions: {}, version: null };
    const items = new DmItems(() => Promise.resolve({ items: [{ ...lamp, name: 5 }, lamp], broken: [] }), open);
    await items.need();
    expect(names(items)).toEqual(['Lamp']);
    expect(items.find('lamp')).toEqual(lamp);
  });

  test('a hand-out waits for it only so long', async () => {
    const items = new DmItems(() => new Promise(() => undefined), open);
    await items.soon(5);
    expect(items.items).toBeNull();
  });
});
