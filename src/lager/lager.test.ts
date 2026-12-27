/* eslint-disable ts-patterns/no-magic-numbers -- counts, gold and times are the test data */
// The Lager as the app sees it (lager.ts) and keeps it (lager.svelte.ts), on the stand-in service
// (test/fake-sync.ts). Made-up items only: the group's real list stays in the private repo.
import { describe, expect, test, vi } from 'vitest';
import { FakeSync } from '../../test/fake-sync.ts';
import { SyncApi } from '../sync/api.ts';
import { changedWhen } from '../views/lager/when.ts';
import {
  applyOps,
  countTo,
  draftEnd,
  draftOps,
  draftTo,
  EMPTY_LAGER,
  filterCounts,
  filterSize,
  goldText,
  importOps,
  inRequests,
  LAGER_LIMITS,
  isLager,
  lagerFile,
  lagerFileName,
  movedGroup,
  NO_FILTER,
  noteLine,
  parseGold,
  placeCounts,
  placeKind,
  placesUsed,
  sameItem,
  shownGroups,
  stepDraft,
  toggled,
  withRarities,
  type Lager,
  type LagerFilter,
  type LagerItem,
  type Op,
} from './lager.ts';
import { LagerStore, type LagerCampaign } from './lager.svelte.ts';

const CODE = 'orbit-hazard-melt-ripple';
const NOW = Date.parse('2026-11-15T18:00:00Z');

/** Two groups: magic items with places, materials with counts. */
function sample(): Lager {
  const ops: Op[] = [
    { op: 'addGroup', id: 'g1', name: 'Magic items', kind: 'place' },
    { op: 'addGroup', id: 'g2', name: 'Materials', kind: 'count' },
    {
      op: 'add',
      id: 'a',
      group: 'g1',
      name: 'Goggles of Night',
      count: 1,
      place: 'Lager',
      note: 'Darkvision.\n60 feet.',
      rarity: 'uncommon',
    },
    {
      op: 'add',
      id: 'b',
      group: 'g1',
      name: 'Rope of Climbing',
      count: 1,
      place: 'Aria',
      note: '',
      rarity: 'uncommon',
    },
    { op: 'add', id: 'c', group: 'g1', name: 'Bag of Holding', count: 1, place: 'Aria', note: '', rarity: 'rare' },
    { op: 'add', id: 'd', group: 'g1', name: 'Potion of Healing', count: 2, place: 'm.i.a', note: '' },
    { op: 'add', id: 'e', group: 'g1', name: 'Wand of Light', count: 1, place: 'Bram', note: '' },
    { op: 'add', id: 'f', group: 'g2', name: 'Iron Ore', count: 3, place: '', note: '' },
  ];
  return applyOps(EMPTY_LAGER, ops, 'Aria', NOW);
}

describe('places', () => {
  test('the Lager, gone, or a character', () => {
    expect(['', 'Lager', ' storage ', 'LAGER'].map(placeKind)).toEqual(['lager', 'lager', 'lager', 'lager']);
    expect(['Gone', 'm.i.a', '-', 'weg', 'Verkauft'].map(placeKind)).toEqual(['gone', 'gone', 'gone', 'gone', 'gone']);
    expect(placeKind('Aria')).toBe('character');
  });

  test('the filter counts and the characters most used first', () => {
    const lager = sample();
    expect(placeCounts(lager)).toEqual({ all: 5, lager: 1, character: 3, gone: 1 });
    expect(placesUsed(lager)).toEqual(['Aria', 'Bram']);
  });
});

describe('the list', () => {
  test('search finds every word in the name, place or note; a filter hides the materials', () => {
    const lager = sample();
    const only = (places: LagerFilter['places']): LagerFilter => ({ ...NO_FILTER, places });
    const names = (query: string, filter: LagerFilter = NO_FILTER) =>
      shownGroups(lager, query, filter).map(({ items }) => items.map((item) => item.name));
    expect(names('of aria')).toEqual([['Rope of Climbing', 'Bag of Holding'], []]);
    expect(names('', only(['gone']))).toEqual([['Potion of Healing'], []]);
    expect(names('')[1]).toEqual(['Iron Ore']);
    // "60 feet" is only in the goggles' note; "goggles feet" mixes the name and the note.
    expect(names('60 FEET')).toEqual([['Goggles of Night'], []]);
    expect(names('goggles feet', only(['lager']))).toEqual([['Goggles of Night'], []]);
    expect(names('feet', only(['character']))).toEqual([[], []]);
    expect(shownGroups(lager, 'goggles')[0]?.total).toBe(5);
  });

  test('the filter adds up inside a section and narrows across them', () => {
    const lager = sample();
    const names = (filter: LagerFilter) => shownGroups(lager, '', filter)[0]?.items.map((item) => item.name);
    // In the Lager or with Bram.
    expect(names({ ...NO_FILTER, places: ['lager'], who: ['Bram'] })).toEqual(['Goggles of Night', 'Wand of Light']);
    // Uncommon or rare, and with Aria.
    expect(names({ places: [], who: ['Aria'], rarities: ['uncommon', 'rare'] })).toEqual([
      'Rope of Climbing',
      'Bag of Holding',
    ]);
    // '' is "no rarity set".
    expect(names({ ...NO_FILTER, rarities: [''] })).toEqual(['Potion of Healing', 'Wand of Light']);
    expect(names({ ...NO_FILTER, who: ['Cora'] })).toEqual([]);
  });

  test('the filter is switched choice by choice, and its numbers count each choice alone', () => {
    let filter = toggled(NO_FILTER, 'rarities', 'rare');
    filter = toggled(filter, 'who', 'Aria');
    expect(filter).toEqual({ places: [], who: ['Aria'], rarities: ['rare'] });
    expect(filterSize(filter)).toBe(2);
    expect(toggled(filter, 'rarities', 'rare').rarities).toEqual([]);
    const counts = filterCounts(sample());
    expect(counts.places).toEqual({ lager: 1, character: 3, gone: 1 });
    expect([...counts.who]).toEqual([
      ['Aria', 2],
      ['Bram', 1],
    ]);
    // A carrier on in the filter whose items all went elsewhere stays a choice, with 0, so it can be switched off.
    expect([...filterCounts(sample(), { ...NO_FILTER, who: ['Cora'] }).who]).toEqual([
      ['Aria', 2],
      ['Bram', 1],
      ['Cora', 0],
    ]);
    expect(counts.rarities).toEqual({
      '': 2,
      common: 0,
      uncommon: 2,
      rare: 1,
      'very rare': 0,
      legendary: 0,
      artifact: 0,
    });
  });

  test("under the name: the note's first line, or the line a search found the item by", () => {
    const goggles = sample().items[0] as LagerItem;
    expect(noteLine(goggles, '')).toBe('Darkvision.');
    expect(noteLine(goggles, 'goggles')).toBe('Darkvision.');
    expect(noteLine(goggles, 'feet')).toBe('60 feet.');
    expect(noteLine(goggles, 'night 60')).toBe('60 feet.');
    // A hit far into a long line: cut in front at a word, so the hit shows in the row.
    const long = { ...goggles, note: 'Intro.\nThis crystal is worth a lot when you sell it to a dwarf in the city.' };
    expect(noteLine(long, 'dwarf')).toBe('… sell it to a dwarf in the city.');
    expect(noteLine(long, 'crystal')).toBe('This crystal is worth a lot when you sell it to a dwarf in the city.');
  });

  test('a name the group has already, whatever its case and spaces', () => {
    expect(sameItem(sample(), 'g2', ' iron ore ')?.id).toBe('f');
    expect(sameItem(sample(), 'g1', 'iron ore')).toBeNull();
  });
});

describe('changes shown at once', () => {
  test('counts move by the difference and stay between 0 and the limit', () => {
    const lager = applyOps(sample(), [{ op: 'count', id: 'f', by: -5 }], 'Bram', NOW + 1);
    expect(lager.items.find((item) => item.id === 'f')).toMatchObject({ count: 0, by: 'Bram', updated: NOW + 1 });
    expect(lager).toMatchObject({ by: 'Bram', updated: NOW + 1 });
  });

  test('set changes only what it names, and only into a group that exists', () => {
    const lager = applyOps(
      sample(),
      [
        { op: 'set', id: 'a', place: 'Bram' },
        { op: 'set', id: 'b', group: 'nowhere', name: 'Rope' },
      ],
      'Bram',
      NOW,
    );
    expect(lager.items.find((item) => item.id === 'a')).toMatchObject({ place: 'Bram', note: 'Darkvision.\n60 feet.' });
    expect(lager.items.find((item) => item.id === 'b')).toMatchObject({ name: 'Rope', group: 'g1' });
  });

  test('an add into a missing group, or with an id that exists, does nothing', () => {
    const before = sample();
    const add = { op: 'add', count: 1, place: '', note: '', name: 'X' } as const;
    const lager = applyOps(
      before,
      [
        { ...add, id: 'a', group: 'g1' },
        { ...add, id: 'z', group: 'gone' },
      ],
      'A',
      NOW,
    );
    expect(lager.items).toEqual(before.items);
  });

  test('removing a group takes its items with it; gold by a difference or to an amount', () => {
    const lager = applyOps(
      sample(),
      [
        { op: 'removeGroup', id: 'g2' },
        { op: 'gold', to: 1000 },
        { op: 'gold', by: -300 },
        { op: 'goldNote', note: 'for the ship' },
      ],
      'A',
      NOW,
    );
    expect(lager.groups.map((group) => group.id)).toEqual(['g1']);
    expect(lager.items.some((item) => item.group === 'g2')).toBe(false);
    expect(lager).toMatchObject({ copper: 700, goldNote: 'for the ship' });
  });
});

describe('typed counts and several at once', () => {
  const ore = (lager: Lager) => lager.items.find((item) => item.id === 'f') as LagerItem;

  test('a typed count goes as the difference to the count shown now', () => {
    const lager = sample();
    expect(countTo(lager, 'f', 48)).toEqual({ op: 'count', id: 'f', by: 45 });
    expect(countTo(lager, 'f', 0)).toEqual({ op: 'count', id: 'f', by: -3 });
    expect(countTo(lager, 'f', 3)).toBeNull();
    expect(countTo(lager, 'gone-id', 5)).toBeNull();
    // Someone else's +2 arrived first: typing 48 still ends at 48.
    const later = applyOps(lager, [{ op: 'count', id: 'f', by: 2 }], 'Bram', NOW);
    expect(countTo(later, 'f', 48)).toEqual({ op: 'count', id: 'f', by: 43 });
    expect(countTo(lager, 'f', 5_000_000)).toEqual({ op: 'count', id: 'f', by: 999_997 });
  });

  test('the draft never takes a count below 0', () => {
    const lager = sample();
    let draft = stepDraft({}, ore(lager), -2);
    expect(draft).toEqual({ f: -2 });
    draft = stepDraft(draft, ore(lager), -5);
    expect(draft).toEqual({ f: -3 });
    expect(stepDraft(draft, ore(lager), 1)).toEqual({ f: -2 });
    expect(draftTo(draft, ore(lager), 10)).toEqual({ f: 7 });
  });

  test('a draft under a count someone else lowered ends at 0, and + counts up from there', () => {
    const lager = sample();
    const draft = stepDraft({}, ore(lager), -3);
    // Someone took 2 meanwhile: 3 became 1, the draft's −3 ends at 0, not below.
    const later = applyOps(lager, [{ op: 'count', id: 'f', by: -2 }], 'Bram', NOW);
    expect(draftEnd(ore(later), draft)).toBe(0);
    // The first + shows 1 at once instead of disappearing into the −3.
    expect(draftEnd(ore(later), stepDraft(draft, ore(later), 1))).toBe(1);
    // Only what still changes goes: −1, and nothing once the count is already 0.
    expect(draftOps(later, draft)).toEqual([{ op: 'count', id: 'f', by: -1 }]);
    const empty = applyOps(later, [{ op: 'count', id: 'f', by: -1 }], 'Bram', NOW);
    expect(draftOps(empty, draft)).toEqual([]);
  });

  test('the draft goes as one request, without items that are gone or unchanged', () => {
    const lager = applyOps(
      sample(),
      [{ op: 'add', id: 'g', group: 'g2', name: 'Silver Ore', count: 1, place: '', note: '' }],
      'Aria',
      NOW,
    );
    const ops = draftOps(lager, { f: -2, g: 4, a: 0, removed: 3 });
    expect(ops).toEqual([
      { op: 'count', id: 'f', by: -2 },
      { op: 'count', id: 'g', by: 4 },
    ]);
    const after = applyOps(lager, ops, 'Aria', NOW);
    expect(after.items.filter((item) => item.group === 'g2').map((item) => item.count)).toEqual([1, 5]);
  });
});

describe('group order', () => {
  test('a group moves a step up or down, not past either end', () => {
    const lager = sample();
    expect(movedGroup(lager, 'g2', -1)).toEqual(['g2', 'g1']);
    expect(movedGroup(lager, 'g1', 1)).toEqual(['g2', 'g1']);
    expect(movedGroup(lager, 'g1', -1)).toBeNull();
    expect(movedGroup(lager, 'g2', 1)).toBeNull();
    expect(movedGroup(lager, 'nowhere', 1)).toBeNull();
  });

  test('the order shows at once; a group the order doesn’t name follows the named ones', () => {
    const three = applyOps(sample(), [{ op: 'addGroup', id: 'g3', name: 'Potions', kind: 'count' }], 'A', NOW);
    const ids = (ops: Op[]) => applyOps(three, ops, 'A', NOW).groups.map((group) => group.id);
    expect(ids([{ op: 'orderGroups', ids: ['g2', 'g1'] }])).toEqual(['g2', 'g1', 'g3']);
    expect(ids([{ op: 'orderGroups', ids: ['g3', 'gone'] }])).toEqual(['g3', 'g1', 'g2']);
  });
});

describe('gold', () => {
  test('a new total, typed in either language', () => {
    expect(['1234.5', '1234,5', '1.234,5', '1,234.50', ' 12 ', '0,05'].map(parseGold)).toEqual(
      [123_450, 123_450, 123_450, 123_450, 1_200, 5].map((to) => ({ to })),
    );
    expect(['', 'abc', '.5', '1e3', '100 gp', '+', '--3', '+-3', '5+'].map(parseGold)).toEqual(Array(9).fill(null));
  });

  test('a leading + or − changes it by that amount', () => {
    // The hyphen, the minus sign and the dash a phone's keyboard may make of a hyphen all take away.
    expect(['+50', '-20', '−20', '–20', '+ 1.234,5', '-0,5', '+1,234.50'].map(parseGold)).toEqual(
      [5_000, -2_000, -2_000, -2_000, 123_450, -50, 123_450].map((by) => ({ by })),
    );
  });

  test('shown in the locale, without trailing zeros', () => {
    expect(goldText(123_450, 'en')).toBe('1,234.5');
    expect(goldText(123_450, 'de')).toBe('1.234,5');
    expect(goldText(1_200, 'en')).toBe('12');
  });
});

describe('a copy', () => {
  test('saved as a list file, it imports back into the same list', () => {
    const lager = { ...sample(), copper: 123_450, goldNote: 'after the market' };
    let next = 0;
    const ops = importOps(JSON.parse(JSON.stringify(lagerFile(lager))), () => `copy${++next}`);
    const copy = applyOps(EMPTY_LAGER, ops ?? [], 'Bram', NOW + 1);
    const shape = (each: Lager) => ({
      copper: each.copper,
      goldNote: each.goldNote,
      groups: each.groups.map((group) => [group.name, group.kind]),
      items: each.items.map((item) => [
        each.groups.find((group) => group.id === item.group)?.name,
        item.name,
        item.count,
        item.place,
        item.note,
      ]),
    });
    expect(shape(copy)).toEqual(shape(lager));
  });

  test('named with the day it was saved', () => {
    expect(lagerFileName(new Date(2026, 10, 6, 23, 30))).toBe('mpmb-web-lager-2026-11-06.json');
  });
});

describe('import', () => {
  let next = 0;
  const newId = () => `id${++next}`;

  test('a list file becomes groups, items and gold, cut to the limits', () => {
    const ops = importOps(
      {
        copper: 500,
        goldNote: 'saved',
        groups: [
          { name: 'Magic items', kind: 'place', items: [{ name: 'Goggles of Night' }, { name: ' ' }] },
          { name: 'Materials', kind: 'count', items: [{ name: 'Iron Ore', count: 4, note: 'x'.repeat(30_000) }] },
        ],
      },
      newId,
    );
    expect(ops?.map((op) => op.op)).toEqual(['addGroup', 'add', 'addGroup', 'add', 'gold', 'goldNote']);
    expect(ops?.[1]).toMatchObject({ name: 'Goggles of Night', place: 'Lager', count: 1 });
    expect(ops?.[3]).toMatchObject({ name: 'Iron Ore', place: '', count: 4 });
    expect((ops?.[3] as { note: string }).note).toHaveLength(20_000);
  });

  test('a list as long as a Lager can be is taken, a longer one refused', () => {
    const listOf = (count: number) => ({
      groups: [
        { name: 'Materials', kind: 'count', items: Array.from({ length: count }, () => ({ name: 'Iron Ore' })) },
      ],
    });
    expect(importOps(listOf(LAGER_LIMITS.items), newId)).toHaveLength(LAGER_LIMITS.items + 1);
    expect(importOps(listOf(LAGER_LIMITS.items + 1), newId)).toBeNull();
    const groups = Array.from({ length: LAGER_LIMITS.groups + 1 }, () => ({ name: 'G', kind: 'count', items: [] }));
    expect(importOps({ groups }, newId)).toBeNull();
  });

  test('goes in several requests when it has too many ops or too much text for one, in its order', () => {
    const ops = Array.from({ length: 5 }, (_, i): Op => ({ op: 'gold', to: i }));
    const each = JSON.stringify(ops[0]).length;
    expect(inRequests(ops, 2).map((part) => part.length)).toEqual([2, 2, 1]);
    expect(inRequests(ops, 5, each * 3).map((part) => part.length)).toEqual([3, 2]);
    expect(inRequests(ops, 5, 1).map((part) => part.length)).toEqual([1, 1, 1, 1, 1]);
    expect(inRequests(ops, 2).flat()).toEqual(ops);
    expect(inRequests([])).toEqual([]);
  });

  test('anything else is refused', () => {
    expect(importOps(null, newId)).toBeNull();
    expect(importOps({ groups: 'no' }, newId)).toBeNull();
    expect(importOps({ groups: [{ name: 'X', kind: 'boxes', items: [] }] }, newId)).toBeNull();
    expect(importOps({ groups: [] }, newId)).toBeNull();
  });
});

test('a broken answer is not a Lager', () => {
  expect(isLager(sample())).toBe(true);
  expect([null, {}, { version: 1 }, 'x'].some(isLager)).toBe(false);
});

test('when it changed: just now, a time today, a date before', () => {
  const t = { lagerChangedNow: 'just now', locale: 'en-GB' };
  expect(changedWhen(NOW - 10_000, NOW, t)).toBe('just now');
  // A time of day: "17:00" matches, "just now" doesn't. Try it: https://regex101.com/?regex=%5Cd%5Cd%3A%5Cd%5Cd&testString=17%3A00
  expect(changedWhen(NOW - 3_600_000, NOW, t)).toMatch(/\d\d:\d\d/);
  // With the month: "12 Nov 2026, 18:00" matches, "18:00" doesn't. Try it: https://regex101.com/?regex=Nov&testString=12%20Nov%202026
  expect(changedWhen(NOW - 3 * 86_400_000, NOW, t)).toMatch(/Nov/);
});

describe('the store', () => {
  async function device(service: FakeSync, name: string) {
    let token: string | null = null;
    const api = new SyncApi(() => token, 'https://sync.test', service.fetcher);
    const login = await api.login(CODE, name);
    token = login.token;
    return new LagerStore(
      api,
      () => login.player,
      () => service.now,
    );
  }

  function serviceWithPlayer(): FakeSync {
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    return service;
  }

  test('without a sync code it is off and asks nothing', async () => {
    const service = serviceWithPlayer();
    const store = new LagerStore(new SyncApi(() => null, 'https://sync.test', service.fetcher), () => null);
    await store.refresh();
    expect(store.status).toBe('off');
    expect(service.log).toEqual([]);
  });

  test('a change on one device shows on the other at its next read; an unchanged Lager is a short answer', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    const ipad = await device(service, 'iPad');
    await laptop.refresh();
    await ipad.refresh();
    expect(laptop.status).toBe('ready');

    const sent = laptop.change([{ op: 'addGroup', id: 'g', name: 'Materials', kind: 'count' }]);
    // Shown at once, before the answer.
    expect(laptop.lager?.groups).toHaveLength(1);
    expect(laptop.sending).toBe(1);
    expect(await sent).toBe(true);
    expect(laptop.sending).toBe(0);
    expect(laptop.lager?.version).toBe(1);

    await ipad.refresh();
    expect(ipad.lager?.groups.map((group) => group.name)).toEqual(['Materials']);
    expect(ipad.lager?.by).toBe('Anna');
    await ipad.refresh();
    expect(ipad.lager?.version).toBe(1);
  });

  test('changes go out in order; two +1 from two devices both count', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    const ipad = await device(service, 'iPad');
    await laptop.refresh();
    await laptop.change([
      { op: 'addGroup', id: 'g', name: 'Materials', kind: 'count' },
      { op: 'add', id: 'i', group: 'g', name: 'Iron Ore', count: 1, place: '', note: '' },
    ]);
    await ipad.refresh();
    const both = [laptop.change([{ op: 'count', id: 'i', by: 1 }]), ipad.change([{ op: 'count', id: 'i', by: 1 }])];
    const more = laptop.change([{ op: 'count', id: 'i', by: 1 }]);
    expect(await Promise.all([...both, more])).toEqual([true, true, true]);
    await laptop.refresh();
    expect(laptop.lager?.items[0]?.count).toBe(4);
  });

  test('a change whose answer got lost is sent again and counts once', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    await laptop.refresh();
    await laptop.change([
      { op: 'addGroup', id: 'g', name: 'Materials', kind: 'count' },
      { op: 'add', id: 'i', group: 'g', name: 'Iron Ore', count: 1, place: '', note: '' },
    ]);
    // The next POST reaches the service, but its answer doesn't come back.
    const fetcher = service.fetcher;
    let lose = true;
    Object.assign(service, {
      fetcher: async (url: string, init: RequestInit) => {
        const response = await fetcher(url, init);
        if (init.method === 'POST' && lose) {
          lose = false;
          throw new TypeError('NetworkError when attempting to fetch resource.');
        }
        return response;
      },
    });
    const api = new SyncApi(
      () => service.devices[0]?.token ?? null,
      'https://sync.test',
      (url, init) => service.fetcher(url, init),
    );
    const store = new LagerStore(api, () => 'Anna');
    await store.refresh();
    expect(await store.change([{ op: 'count', id: 'i', by: 1 }])).toBe(true);
    expect(service.lager.items[0]?.count).toBe(2);
    expect(store.lager?.items[0]?.count).toBe(2);
  });

  test('a read that started before a change and answers after it does not undo the change on screen', async () => {
    const service = serviceWithPlayer();
    const ipad = await device(service, 'iPad');
    await ipad.refresh();
    await ipad.change([
      { op: 'addGroup', id: 'g', name: 'Materials', kind: 'count' },
      { op: 'add', id: 'i', group: 'g', name: 'Iron Ore', count: 1, place: '', note: '' },
    ]);
    // A laptop whose polls the service answers at once, but whose answers arrive only when `late` lets them.
    const fetcher = service.fetcher;
    let late: Promise<void> | null = null;
    let arrive = () => {};
    const api = new SyncApi(
      () => service.devices[0]?.token ?? null,
      'https://sync.test',
      async (url, init) => {
        const response = await fetcher(url, init);
        if (init.method === 'GET' && late) await late;
        return response;
      },
    );
    const laptop = new LagerStore(api, () => 'Anna');
    await laptop.refresh();
    // The iPad changes the gold, so the laptop's next poll brings a whole Lager: the one before its own +1.
    await ipad.change([{ op: 'gold', to: 100 }]);
    late = new Promise<void>((resolve) => (arrive = resolve));
    const poll = laptop.refresh();
    await vi.waitFor(() => expect(service.log.at(-1)).toMatch(/GET \/lager/));
    expect(await laptop.change([{ op: 'count', id: 'i', by: 1 }])).toBe(true);
    expect(laptop.lager?.items[0]?.count).toBe(2);
    arrive();
    await poll;
    expect(laptop.lager?.items[0]?.count).toBe(2);
    expect(laptop.lager?.copper).toBe(100);
  });

  test('an import goes only into an empty Lager, and only once', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    const ipad = await device(service, 'iPad');
    await laptop.refresh();
    await ipad.refresh();
    const list: Op[] = [
      { op: 'addGroup', id: 'g', name: 'Materials', kind: 'count' },
      { op: 'add', id: 'i', group: 'g', name: 'Iron Ore', count: 3, place: '', note: '' },
    ];
    const relist = (suffix: string): Op[] => [
      { op: 'addGroup', id: `g${suffix}`, name: 'Materials', kind: 'count' },
      { op: 'add', id: `i${suffix}`, group: `g${suffix}`, name: 'Iron Ore', count: 3, place: '', note: '' },
    ];
    // Two taps on this device: the second finds the first still reading and does nothing.
    const twice = await Promise.all([laptop.importList(list), laptop.importList(relist('2'))]);
    expect(twice).toEqual([true, false]);
    // The iPad still shows the empty Lager from before, but reads before it sends.
    expect(ipad.lager?.groups).toEqual([]);
    expect(await ipad.importList(relist('3'))).toBe(false);
    expect(service.lager.groups).toHaveLength(1);
    expect(service.lager.items).toHaveLength(1);
    expect(ipad.importing).toBe(false);
  });

  /** A copy of a Lager with this many entries, as "Import a list" reads it. */
  const longList = (count: number): Op[] => [
    { op: 'addGroup', id: 'g', name: 'Materials', kind: 'count' },
    ...Array.from({ length: count }, (_, i): Op => ({
      op: 'add',
      id: `i${i}`,
      group: 'g',
      name: `Ore ${i}`,
      count: 1,
      place: '',
      note: '',
    })),
    { op: 'gold', to: 700 },
  ];

  test('a copy of a full Lager comes back whole, in as many requests as it needs', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    await laptop.refresh();
    expect(await laptop.importList(longList(LAGER_LIMITS.items))).toBe(true);
    expect(service.lager.items).toHaveLength(LAGER_LIMITS.items);
    expect(service.lager.copper).toBe(700);
    expect(laptop.sending).toBe(0);
  });

  test('a long list whose line breaks in the middle still arrives whole', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    await laptop.refresh();
    const importing = laptop.importList(longList(1100));
    await vi.waitFor(() => expect(service.lager.items.length).toBeGreaterThan(0));
    service.offline = true;
    await new Promise((resolve) => setTimeout(resolve, 20));
    service.offline = false;
    expect(await importing).toBe(true);
    expect(service.lager.items).toHaveLength(1100);
    expect(service.lager.copper).toBe(700);
  });

  test('"Synced" gets its time only once none of this device\'s changes is still on its way', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    await laptop.refresh();
    expect(laptop.sentAt).toBeNull();
    const first = laptop.change([{ op: 'gold', to: 100 }]);
    const second = laptop.change([{ op: 'gold', to: 200 }]);
    expect(await first).toBe(true);
    expect(laptop.sentAt).toBeNull();
    expect(await second).toBe(true);
    expect(laptop.sentAt).toBe(service.now);
  });

  test('a change the service refuses is dropped again, and the store says so', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    await laptop.refresh();
    const refused = { status: 403, body: { error: 'too many items' } };
    const handle = service.handle.bind(service);
    service.handle = (method, ...rest) => (method === 'POST' ? refused : handle(method, ...rest));
    const sent = laptop.change([{ op: 'gold', to: 500 }]);
    expect(laptop.lager?.copper).toBe(500);
    expect(await sent).toBe(false);
    expect(laptop.failed).toBe('refused');
    expect(laptop.sending).toBe(0);
    expect(laptop.lager?.copper).toBe(0);

    service.handle = handle;
    expect(await laptop.change([{ op: 'gold', to: 700 }])).toBe(true);
    expect(laptop.failed).toBeNull();
    expect(laptop.lager?.copper).toBe(700);
  });

  test('a note the Lager has no more room for is taken back, and the store says why', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    await laptop.refresh();
    const long = 'x'.repeat(LAGER_LIMITS.note);
    const full = Math.floor(LAGER_LIMITS.notes / LAGER_LIMITS.note);
    const list = longList(full).map((op) => (op.op === 'add' ? { ...op, note: long } : op));
    expect(await laptop.importList(list)).toBe(true);
    const one = { op: 'add', id: 'more', group: 'g', name: 'Rope', count: 1, place: '', note: 'knotted' } as const;
    expect(await laptop.change([one])).toBe(false);
    expect(laptop.failed).toBe('full');
    expect(laptop.lager?.items).toHaveLength(full);
    expect(await laptop.change([{ op: 'set', id: 'i0', note: '' }, one])).toBe(true);
    expect(laptop.failed).toBeNull();
  });

  test('a list with too much in its notes is not imported in part', async () => {
    const service = serviceWithPlayer();
    const laptop = await device(service, 'Laptop');
    await laptop.refresh();
    // Of two bytes each: as letters alone they would fit.
    const long = 'é'.repeat(LAGER_LIMITS.note);
    const count = Math.ceil(LAGER_LIMITS.notes / LAGER_LIMITS.note);
    const list = longList(count).map((op) => (op.op === 'add' ? { ...op, note: long } : op));
    expect(await laptop.importList(list)).toBe(false);
    expect(laptop.failed).toBe('full');
    expect(service.lager.groups).toEqual([]);
  });
});

/** A localStorage in memory. */
function memory(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

describe('the store on a bad line: requests without an answer', () => {
  const MATERIALS: Op[] = [
    { op: 'addGroup', id: 'g', name: 'Materials', kind: 'count' },
    { op: 'add', id: 'i', group: 'g', name: 'Iron Ore', count: 10, place: '', note: '' },
  ];
  const count = (by: number): Op => ({ op: 'count', id: 'i', by });

  /** Anna's laptop on a service whose Lager has 10 iron ore; `store` again is the page loaded anew. */
  async function table() {
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    service.addPlayer('Bram', 'cedar-falcon-moss-tide');
    let token: string | null = null;
    const api = new SyncApi(
      () => token,
      'https://sync.test',
      (url, init) => service.fetcher(url, init),
    );
    token = (await api.login(CODE, 'Laptop')).token;
    const storage = memory();
    let player: string | null = 'Anna';
    const page = () =>
      new LagerStore(
        api,
        () => player,
        () => service.now,
        () => null,
        { storage, retryMs: 5 },
      );
    const store = page();
    await store.refresh();
    await store.change(MATERIALS);
    return { service, store, storage, page, signIn: (name: string | null) => (player = name) };
  }

  /** How many changes wait in the browser's storage. */
  const kept = (storage: Pick<Storage, 'getItem'>): number =>
    (JSON.parse(storage.getItem('mpmb-web.lager-unsent') ?? '[]') as unknown[]).length;

  /** Until the request before gets no answer and the app gave up on it. */
  async function losesOne(service: FakeSync) {
    await vi.waitFor(() => expect(service.hangingCount).toBeGreaterThan(0));
    service.loseHanging();
  }

  test('changes stay on screen and go out again until they arrive, each counted once', async () => {
    const { service, store } = await table();
    service.silent = true;
    void store.change([count(1)]);
    void store.change([count(1)]);
    void store.change([count(-1)]);
    await losesOne(service);
    await losesOne(service);
    await losesOne(service);
    expect(store.lager?.items[0]?.count).toBe(11);
    expect(store.status).toBe('ready');
    expect(store.weak).toBe(true);
    expect(store.failed).toBeNull();
    expect(store.unsent).toBe(3);
    await vi.waitFor(() => expect(service.hangingCount).toBeGreaterThan(0));
    service.answerHanging();
    await vi.waitFor(() => expect(store.sending).toBe(0));
    expect(service.lager.items[0]?.count).toBe(11);
    expect(store.lager?.items[0]?.count).toBe(11);
    expect(store.weak).toBe(false);
    expect(store.sentAt).toBe(service.now);
  });

  test('a change that arrived, but whose answers were lost, counts once', async () => {
    const { service, store } = await table();
    const fetcher = service.fetcher;
    let lost = 0;
    Object.assign(service, {
      fetcher: async (url: string, init: RequestInit) => {
        const response = await fetcher(url, init);
        if (init.method === 'POST' && lost < 4) {
          lost++;
          throw new TypeError('NetworkError when attempting to fetch resource.');
        }
        return response;
      },
    });
    expect(await store.change([count(1)])).toBe(true);
    expect(lost).toBe(4);
    expect(service.lager.items[0]?.count).toBe(11);
    expect(store.lager?.items[0]?.count).toBe(11);
  });

  test('taps made while one is on its way go out together', async () => {
    const { service, store } = await table();
    service.silent = true;
    void store.change([count(1)]);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    const later = [store.change([count(1)]), store.change([count(1)])];
    const posts = () => service.log.filter((line) => line === 'POST /lager').length;
    const before = posts();
    service.answerHanging();
    expect(await Promise.all(later)).toEqual([true, true]);
    expect(posts() - before).toBe(2);
    expect(service.lager.items[0]?.count).toBe(13);
  });

  test('one missed read changes nothing; two in a row say the line is bad, the next answer that it is fine', async () => {
    const { service, store } = await table();
    service.offline = true;
    await store.refresh();
    expect([store.status, store.weak]).toEqual(['ready', false]);
    await store.refresh();
    expect([store.status, store.weak]).toEqual(['ready', true]);
    expect(store.lager?.items).toHaveLength(1);
    service.offline = false;
    await store.refresh();
    expect([store.status, store.weak]).toEqual(['ready', false]);
  });

  test('without any copy to show, a missed read says there is no connection', async () => {
    const { service, page } = await table();
    service.offline = true;
    const fresh = page();
    await fresh.refresh();
    expect(fresh.status).toBe('offline');
    service.offline = false;
    await fresh.refresh();
    expect(fresh.status).toBe('ready');
  });

  test("an old read's failure does not count against a newer answer", async () => {
    const { service, store } = await table();
    service.silent = true;
    const old = [store.refresh(), store.refresh()];
    await vi.waitFor(() => expect(service.hangingCount).toBe(2));
    service.silent = false;
    await store.refresh();
    service.loseHanging();
    await Promise.all(old);
    expect([store.status, store.weak]).toEqual(['ready', false]);
  });

  test('looking at it asks one question at a time, however long the answer takes', async () => {
    const { service, store } = await table();
    service.silent = true;
    store.look();
    store.look();
    store.look();
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    service.loseHanging();
    await vi.waitFor(() => {
      store.look();
      expect(service.hangingCount).toBe(1);
    });
    service.answerHanging();
  });

  test('a page loaded anew sends what the last one could not, once', async () => {
    const { service, store, storage, page } = await table();
    service.silent = true;
    void store.change([count(5)]);
    await losesOne(service);
    expect(kept(storage)).toBe(1);
    // The old page is gone with its timers; its last request may still arrive after all.
    await vi.waitFor(() => expect(service.hangingCount).toBeGreaterThan(0));
    const next = page();
    next.resume();
    expect(next.unsent).toBe(1);
    service.answerHanging();
    await vi.waitFor(() => expect(next.sending).toBe(0));
    expect(service.lager.items[0]?.count).toBe(15);
    expect(next.lager?.items[0]?.count).toBe(15);
    expect(kept(storage)).toBe(0);
  });

  test("another player's unsent changes are not sent with this one's code, nor is one from long ago", async () => {
    const { service, store, storage, page, signIn } = await table();
    service.offline = true;
    void store.change([count(5)]);
    await vi.waitFor(() => expect(kept(storage)).toBe(1));
    service.offline = false;
    signIn('Bram');
    const bram = page();
    bram.resume();
    expect(bram.unsent).toBe(0);
    expect(kept(storage)).toBe(1);
    signIn('Anna');
    service.now += 8 * 24 * 3_600_000;
    const anna = page();
    anna.resume();
    expect(anna.unsent).toBe(0);
    expect(kept(storage)).toBe(0);
  });

  test('a move that needs an answer gives up after two tries and is taken back; taps before it stay', async () => {
    const { service, store } = await table();
    service.silent = true;
    void store.change([count(1)]);
    const asked = store.ask([{ op: 'gold', to: 500 }]);
    expect(store.asking).toBe(true);
    await losesOne(service);
    await losesOne(service);
    expect(await asked).toBe(false);
    expect(store.asking).toBe(false);
    expect(store.failed).toBe('offline');
    expect(store.lager?.copper).toBe(0);
    expect(store.lager?.items[0]?.count).toBe(11);
    // The tap from before gets through: the note about the move stays until the player does something again.
    service.answerHanging();
    await vi.waitFor(() => {
      service.answerHanging();
      expect(store.sending).toBe(0);
    });
    expect(service.lager.items[0]?.count).toBe(11);
    expect(service.lager.copper).toBe(0);
    expect(store.failed).toBe('offline');
    void store.change([count(1)]);
    expect(store.failed).toBeNull();
  });

  test('a move while the service no longer knows this device is taken back at once', async () => {
    const { service, store } = await table();
    service.devices.length = 0;
    expect(await store.ask([{ op: 'gold', to: 500 }])).toBe(false);
    expect(store.asking).toBe(false);
    expect(store.failed).toBe('refused');
    expect(store.lager?.copper).toBe(0);
  });

  test('a second tab that sends what waits here: a tap made after that still counts', async () => {
    const { service, store, page } = await table();
    service.silent = true;
    void store.change([count(1)]);
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    // Waits behind the first one. The other tab, opened now, sends both.
    void store.change([count(1)]);
    service.silent = false;
    const other = page();
    expect(await other.flush()).toBe(true);
    expect(service.lager.items[0]?.count).toBe(12);
    void store.change([count(1)]);
    expect(store.unsent).toBe(3);
    service.loseHanging();
    await vi.waitFor(() => expect(store.sending).toBe(0));
    expect(service.lager.items[0]?.count).toBe(13);
    expect(store.lager?.items[0]?.count).toBe(13);
  });

  test('sending at once says whether everything got out', async () => {
    const { service, store } = await table();
    service.offline = true;
    void store.change([count(1)]);
    expect(await store.flush()).toBe(false);
    service.offline = false;
    expect(await store.flush()).toBe(true);
    expect(service.lager.items[0]?.count).toBe(11);
    expect(await store.flush()).toBe(true);
  });
});

describe('rarity', () => {
  test('an add gives a rarity or none; a set changes it only when it names one', () => {
    const lager = applyOps(
      sample(),
      [
        { op: 'set', id: 'a', rarity: 'legendary' },
        { op: 'set', id: 'b', note: 'knotted' },
        { op: 'set', id: 'c', rarity: '' },
      ],
      'Bram',
      NOW,
    );
    const rarity = (id: string) => lager.items.find((item) => item.id === id)?.rarity;
    expect([rarity('a'), rarity('b'), rarity('c'), rarity('d'), rarity('f')]).toEqual([
      'legendary',
      'uncommon',
      '',
      '',
      '',
    ]);
  });

  test('an answer from a service before rarities reads as no rarity on every item', () => {
    const lager = sample();
    const old = { ...lager, items: lager.items.map(({ rarity: _rarity, ...item }) => item) } as unknown as Lager;
    expect(withRarities(old).items.map((item) => item.rarity)).toEqual(['', '', '', '', '', '']);
    const odd = { ...lager, items: [{ ...lager.items[0], rarity: 'mythic' }] } as unknown as Lager;
    expect(withRarities(odd).items[0]?.rarity).toBe('');
    // Nothing to mend: the same object, so the panel doesn't draw again for nothing.
    expect(withRarities(lager)).toBe(lager);
  });

  test("the copy keeps the rarity, and an import reads it back (and skips a word it doesn't know)", () => {
    const file = lagerFile(sample());
    expect(file.groups[0]?.items[0]).toMatchObject({ name: 'Goggles of Night', rarity: 'uncommon' });
    expect(file.groups[0]?.items[3]).not.toHaveProperty('rarity');
    let n = 0;
    const ops = importOps(file, () => `id-${n++}`) ?? [];
    const again = applyOps(EMPTY_LAGER, ops, 'Aria', NOW);
    expect(again.items.map((item) => item.rarity)).toEqual(sample().items.map((item) => item.rarity));
    const odd = { groups: [{ name: 'Magic', kind: 'place', items: [{ name: 'Orb', rarity: 'Mythic' }] }] };
    expect(importOps(odd, () => `id-${n++}`)?.[1]).not.toHaveProperty('rarity');
  });
});

describe('a Lager per campaign', () => {
  const ADD_GROUP: Op = { op: 'addGroup', id: 'g', name: 'Loot', kind: 'place' };

  /** Anna plays in Ashfall and The Salt Road; Bram leads Ashfall only. */
  function table() {
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    service.addPlayer('Bram', 'cedar-falcon-moss-tide');
    const ashfall = service.addCampaign('Ashfall', 'Bram', ['Anna']);
    const road = service.addCampaign('The Salt Road', null, ['Anna']);
    return { service, ashfall, road };
  }

  async function annaOn(service: FakeSync, campaign: () => LagerCampaign) {
    let token: string | null = null;
    const api = new SyncApi(() => token, 'https://sync.test', service.fetcher);
    const login = await api.login(CODE, 'Laptop');
    token = login.token;
    return new LagerStore(
      api,
      () => login.player,
      () => service.now,
      campaign,
    );
  }

  test("a change goes to the open character's campaign, and the other one's Lager stays apart", async () => {
    const { service, ashfall, road } = table();
    let open: LagerCampaign = road;
    const store = await annaOn(service, () => open);
    await store.refresh();
    expect(await store.change([ADD_GROUP])).toBe(true);
    expect(service.lagerOf(road).groups).toHaveLength(1);
    expect(service.lagerOf(ashfall).groups).toHaveLength(0);

    open = ashfall;
    await store.refresh();
    expect(store.status).toBe('ready');
    expect(store.lager?.groups).toEqual([]);
    expect(service.log.at(-1)).toBe('GET /lager');
  });

  test('without a campaign set the service picks the first one; "none" asks nothing and changes nothing', async () => {
    const { service, ashfall } = table();
    let open: LagerCampaign = null;
    const store = await annaOn(service, () => open);
    await store.refresh();
    await store.change([ADD_GROUP]);
    expect(service.lagerOf(ashfall).groups).toHaveLength(1);

    open = 'none';
    const asked = service.log.length;
    await store.refresh();
    expect(store.status).toBe('none');
    expect(store.lager).toBeNull();
    expect(await store.change([ADD_GROUP])).toBe(false);
    expect(service.log.length).toBe(asked);
  });

  test("an answer for the campaign left meanwhile doesn't show on the new one", async () => {
    const { service, ashfall, road } = table();
    let open: LagerCampaign = road;
    const store = await annaOn(service, () => open);
    await store.refresh();
    const sent = store.change([ADD_GROUP]);
    open = ashfall;
    const read = store.refresh();
    expect(await sent).toBe(true);
    await read;
    await store.refresh();
    expect(store.lager?.groups).toEqual([]);
    expect(service.lagerOf(road).groups).toHaveLength(1);
  });

  test('a campaign the player is not in is refused, and says so instead of "try again"', async () => {
    const { service } = table();
    const other = service.addCampaign('Mirewood', 'Bram', []);
    const store = await annaOn(service, () => other);
    await store.refresh();
    expect(store.status).toBe('outside');
    expect(store.lager).toBeNull();
  });

  test('a player in no campaign yet gets "outside" for the first campaign too', async () => {
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    service.addCampaign('Ashfall', null, []);
    const store = await annaOn(service, () => null);
    await store.refresh();
    expect(store.status).toBe('outside');
  });

  test('a place on the page can say whose Lager it means, until it is left', async () => {
    const { service, ashfall, road } = table();
    const store = await annaOn(service, () => road);
    await store.refresh();
    const leave = store.pin(ashfall);
    expect(store.of).toBe(ashfall);
    await store.refresh();
    expect(await store.ask([ADD_GROUP])).toBe(true);
    expect(service.lagerOf(ashfall).groups).toHaveLength(1);
    expect(service.lagerOf(road).groups).toHaveLength(0);

    // Another place took over meanwhile: leaving the first one doesn't undo that.
    const other = store.pin('none');
    leave();
    expect(store.of).toBe('none');
    other();
    expect(store.of).toBe(road);

    // Two at once, and the newer one goes first: the older one is still there.
    const older = store.pin(ashfall);
    store.pin('none')();
    expect(store.of).toBe(ashfall);
    older();
    expect(store.of).toBe(road);
  });

  test("what is meant for one campaign's Lager never goes to the one shown by now", async () => {
    const { service, ashfall, road } = table();
    const store = await annaOn(service, () => road);
    const leave = store.pin(ashfall);
    await store.refresh();
    leave();
    await store.refresh();
    expect(await store.ask([ADD_GROUP], ashfall)).toBe(false);
    expect(service.lagerOf(road).groups).toHaveLength(0);
    expect(await store.ask([ADD_GROUP], road)).toBe(true);
  });
});
