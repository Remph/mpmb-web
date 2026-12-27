// The group's storage, the "Lager", as the app sees it: the service's answer, the
// small changes ("ops") the app sends, and what the panel shows (search, the place filter, suggestions). Pure, so
// it runs in the tests as it runs in the panel. The service's side is server/lager.ts; the two must agree on the
// ops, which test/sync-real.test.ts checks against the real service. Types and limits come from protocol.ts,
// which the service imports too.
import { localDay } from '../local-day.ts';
import {
  LAGER_LIMITS,
  NOTES_FULL,
  RARITIES,
  type GroupKind,
  type Lager,
  type LagerGroup,
  type LagerItem,
  type Op,
  type Rarity,
} from './protocol.ts';

export type { GroupKind, Lager, LagerGroup, LagerItem, Op, Rarity };
export { LAGER_LIMITS, NOTES_FULL, RARITIES };

/** Gold has at most two decimals: copper is a hundredth of a gold piece. */
const GOLD_DECIMALS = 2;

/** Copper in one gold piece. */
export const COPPER_PER_GOLD = 100;

/** The place a new item gets: the Lager itself. */
export const IN_LAGER = 'Lager';

export type PlaceKind = 'lager' | 'gone' | 'character';

/** Words the group writes for an item that is gone, lowercased and without dots: "Gone", "m.i.a", "-", "weg". */
const GONE_WORDS = new Set(['gone', 'mia', '-', 'weg', 'lost', 'verloren', 'sold', 'verkauft']);

/** What a place means: in the Lager, gone, or with someone. */
export function placeKind(place: string): PlaceKind {
  const word = place.trim().toLowerCase().replaceAll('.', '');
  if (word === '' || word === 'lager' || word === 'storage') return 'lager';
  return GONE_WORDS.has(word) ? 'gone' : 'character';
}

/**
 * The Filter button's choices, for the items of place groups (the magic items). Inside a section the choices add up
 * ("in the Lager" and "Aria": what's stored and what Aria carries); across sections they narrow ("… and rare").
 * `places` and `who` are one section for that: both say where an item is. Empty lists filter nothing.
 */
export interface LagerFilter {
  places: readonly PlaceKind[];
  /** Characters by the name in the place, as placesUsed lists them. */
  who: readonly string[];
  /** '' is "no rarity set". */
  rarities: readonly (Rarity | '')[];
}

export const NO_FILTER: LagerFilter = { places: [], who: [], rarities: [] };

/** How many choices are on: the Filter button's badge. */
export const filterSize = (filter: LagerFilter): number =>
  filter.places.length + filter.who.length + filter.rarities.length;

/** The filter with `value` on in its section, or off when it was on. */
export function toggled<K extends keyof LagerFilter>(
  filter: LagerFilter,
  section: K,
  value: LagerFilter[K][number],
): LagerFilter {
  const list = filter[section] as readonly LagerFilter[K][number][];
  const next = list.includes(value) ? list.filter((each) => each !== value) : [...list, value];
  return { ...filter, [section]: next };
}

/** Whether an item of a place group passes the filter. */
function passes(item: LagerItem, filter: LagerFilter): boolean {
  const anyPlace = !filter.places.length && !filter.who.length;
  const placed = anyPlace || filter.places.includes(placeKind(item.place)) || filter.who.includes(item.place.trim());
  return placed && (!filter.rarities.length || filter.rarities.includes(item.rarity));
}

/** A search's words, lowercased: "Ring  of" is ["ring", "of"]. */
function searchWords(query: string): string[] {
  // Split at runs of white space. Try it: https://regex101.com/?regex=%5Cs%2B&testString=ring%20%20of
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * The groups with their items in the Lager's order, after a search and the filter. The search looks in the
 * name, the place and the note (the materials' texts say what they're for). The filter is about magic items (where
 * they are, their rarity): materials have neither, so their groups show nothing while it's on.
 */
export function shownGroups(
  lager: Lager,
  query: string,
  filter: LagerFilter = NO_FILTER,
): { group: LagerGroup; items: LagerItem[]; total: number }[] {
  const words = searchWords(query);
  const matches = (item: LagerItem) => {
    const text = `${item.name} ${item.place} ${item.note}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const on = filterSize(filter) > 0;
  return lager.groups.map((group) => {
    const all = lager.items.filter((item) => item.group === group.id);
    const kept = (item: LagerItem) => !on || (group.kind === 'place' && passes(item, filter));
    return { group, items: all.filter((item) => kept(item) && matches(item)), total: all.length };
  });
}

/** How far into a line a hit may start before the line is cut in front of it (the row shows about 40 letters). */
const HIT_LEAD = 24;
/** How much of the line stays in front of a hit that was cut to. */
const HIT_BEFORE = 12;

/**
 * The note's line under an item's name: its first line, or, when a search found the item only through its note,
 * the line with the hit, cut in front so the hit shows in the row.
 */
export function noteLine(item: LagerItem, query: string): string {
  const lines = item.note.split('\n');
  const first = lines[0] ?? '';
  const named = `${item.name} ${item.place}`.toLowerCase();
  const words = searchWords(query).filter((word) => !named.includes(word));
  if (!words.length) return first;
  const line = lines.find((each) => words.some((word) => each.toLowerCase().includes(word)));
  if (line === undefined) return first;
  const at = Math.min(...words.map((word) => line.toLowerCase().indexOf(word)).filter((index) => index >= 0));
  if (at <= HIT_LEAD) return line;
  // Start at a word: the last space a little before the hit.
  const space = line.lastIndexOf(' ', at - HIT_BEFORE);
  return `… ${line.slice(space < 0 ? at : space + 1)}`;
}

/** The items of the place groups: the ones the filter is about. */
function placedItems(lager: Lager): LagerItem[] {
  const placed = new Set(lager.groups.filter((group) => group.kind === 'place').map((group) => group.id));
  return lager.items.filter((item) => placed.has(item.group));
}

/** How many items of the place groups are in the Lager, with characters and gone. */
export function placeCounts(lager: Lager): Record<'all' | PlaceKind, number> {
  const items = placedItems(lager);
  const of = (kind: PlaceKind) => items.filter((item) => placeKind(item.place) === kind).length;
  return { all: items.length, lager: of('lager'), character: of('character'), gone: of('gone') };
}

/**
 * The numbers beside the Filter's choices: how many magic items each one alone would show. A carrier still on in
 * `filter` whose last item went elsewhere meanwhile (on another device) stays among the choices with 0, so the player
 * sees it and can switch it off.
 */
export function filterCounts(
  lager: Lager,
  filter: LagerFilter = NO_FILTER,
): {
  places: Record<PlaceKind, number>;
  who: Map<string, number>;
  rarities: Record<Rarity | '', number>;
} {
  const items = placedItems(lager);
  const { lager: stored, character, gone } = placeCounts(lager);
  const who = new Map(
    placesUsed(lager).map((name) => [name, items.filter((item) => item.place.trim() === name).length]),
  );
  for (const name of filter.who) if (!who.has(name)) who.set(name, 0);
  const rarities = Object.fromEntries(
    (['', ...RARITIES] as const).map((rarity) => [rarity, items.filter((item) => item.rarity === rarity).length]),
  ) as Record<Rarity | '', number>;
  return { places: { lager: stored, character, gone }, who, rarities };
}

/** The characters items are with, most used first: the place picker's suggestions. */
export function placesUsed(lager: Lager): string[] {
  const counts = lager.items
    .map((item) => item.place.trim())
    .filter((place) => placeKind(place) === 'character')
    .reduce((all, place) => all.set(place, (all.get(place) ?? 0) + 1), new Map<string, number>());
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([place]) => place);
}

/** Whether two names mean the same thing, whatever their case and spaces ("iron ore " is "Iron Ore"). */
export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** An item of the group with this name. */
export function sameItem(lager: Lager, group: string, name: string): LagerItem | null {
  return lager.items.find((item) => item.group === group && sameName(item.name, name)) ?? null;
}

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/**
 * A typed count as the op that gets there: the difference to the count shown now, like the gold box, so a "+1" someone
 * else sent meanwhile isn't undone. Null when nothing changes or the item is gone.
 */
export function countTo(lager: Lager, id: string, to: number): Op | null {
  const item = lager.items.find((entry) => entry.id === id);
  if (!item) return null;
  const by = clamp(to, LAGER_LIMITS.count) - item.count;
  return by ? { op: 'count', id, by } : null;
}

/**
 * "Change several": per item, the change it will get once the player applies. Kept as differences, not totals, for the
 * same reason as countTo; the row shows where the count will end up.
 */
export type CountDraft = Readonly<Record<string, number>>;

/**
 * Where the draft takes an item's count: never below 0 or above the limit. Someone else's change can lower the count
 * under a draft ("7 → 0", then someone takes 3: the draft's −7 now ends at 0 from 4), so this is clamped every time.
 */
export const draftEnd = (item: LagerItem, draft: CountDraft): number =>
  clamp(item.count + (draft[item.id] ?? 0), LAGER_LIMITS.count);

/** The draft with `id` changed by `by`, counted from where the row shows it ends (draftEnd). */
export function stepDraft(draft: CountDraft, item: LagerItem, by: number): CountDraft {
  return { ...draft, [item.id]: clamp(draftEnd(item, draft) + by, LAGER_LIMITS.count) - item.count };
}

/** The draft with `id` set to end at `to` (a number typed while "Change several" is on). */
export function draftTo(draft: CountDraft, item: LagerItem, to: number): CountDraft {
  return { ...draft, [item.id]: clamp(to, LAGER_LIMITS.count) - item.count };
}

/** The draft as one request: an op per item that still exists and changes. The service applies all or none. */
export function draftOps(lager: Lager, draft: CountDraft): Op[] {
  return lager.items.flatMap((item): Op[] => {
    // Only what still changes the count shown now: a "−3" on a count someone else took to 0 is no change.
    const by = draftEnd(item, draft) - item.count;
    return by ? [{ op: 'count', id: item.id, by }] : [];
  });
}

/**
 * The Lager after `ops`, as the service will make it (server/lager.ts): shown at once while the request is on its
 * way, then replaced by the service's answer. Everything the service ignores (a removed item, a group that is
 * gone, an id that exists) this ignores too.
 */
export function applyOps(lager: Lager, ops: readonly Op[], by: string, now: number): Lager {
  const next = ops.reduce<Lager>((state, op) => applyOne(state, op, by, now), {
    ...lager,
    groups: [...lager.groups],
    items: [...lager.items],
  });
  return { ...next, updated: now, by };
}

type Step<K extends Op['op']> = (
  lager: Lager,
  op: Extract<Op, { op: K }>,
  stamp: { updated: number; by: string },
) => Lager;

const changeItem = (lager: Lager, id: string, change: (item: LagerItem) => LagerItem): Lager => ({
  ...lager,
  items: lager.items.map((item) => (item.id === id ? change(item) : item)),
});

const STEPS: { [K in Op['op']]: Step<K> } = {
  addGroup: (lager, op) =>
    lager.groups.some((group) => group.id === op.id)
      ? lager
      : { ...lager, groups: [...lager.groups, { id: op.id, name: op.name, kind: op.kind }] },
  renameGroup: (lager, op) => ({
    ...lager,
    groups: lager.groups.map((group) => (group.id === op.id ? { ...group, name: op.name } : group)),
  }),
  removeGroup: (lager, op) => ({
    ...lager,
    groups: lager.groups.filter((group) => group.id !== op.id),
    items: lager.items.filter((item) => item.group !== op.id),
  }),
  orderGroups: (lager, op) => ({ ...lager, groups: orderedGroups(lager.groups, op.ids) }),
  add: (lager, op, stamp) => {
    if (lager.items.some((item) => item.id === op.id) || !lager.groups.some((group) => group.id === op.group)) {
      return lager;
    }
    const { id, group, name, count, place, note } = op;
    const item = { id, group, name, count, place, note, rarity: op.rarity ?? '', ...stamp };
    return { ...lager, items: [...lager.items, item] };
  },
  count: (lager, op, stamp) =>
    changeItem(lager, op.id, (item) => ({ ...item, count: clamp(item.count + op.by, LAGER_LIMITS.count), ...stamp })),
  set: (lager, op, stamp) =>
    changeItem(lager, op.id, (item) => ({
      ...item,
      name: op.name ?? item.name,
      place: op.place ?? item.place,
      note: op.note ?? item.note,
      rarity: op.rarity ?? item.rarity,
      group: op.group !== undefined && lager.groups.some((group) => group.id === op.group) ? op.group : item.group,
      ...stamp,
    })),
  remove: (lager, op) => ({ ...lager, items: lager.items.filter((item) => item.id !== op.id) }),
  gold: (lager, op) => ({
    ...lager,
    copper: op.to ?? clamp(lager.copper + (op.by ?? 0), LAGER_LIMITS.copper),
  }),
  goldNote: (lager, op) => ({ ...lager, goldNote: op.note }),
};

/** The groups in the order `ids` names them; any it doesn't name (added meanwhile) follow, as server/lager.ts. */
function orderedGroups(groups: readonly LagerGroup[], ids: readonly string[]): LagerGroup[] {
  const at = (group: LagerGroup) => {
    const index = ids.indexOf(group.id);
    return index < 0 ? ids.length + groups.indexOf(group) : index;
  };
  return [...groups].sort((a, b) => at(a) - at(b));
}

/** The group order after moving one group a step up (-1) or down (+1), or null at the end of the list. */
export function movedGroup(lager: Lager, id: string, by: -1 | 1): string[] | null {
  const ids = lager.groups.map((group) => group.id);
  const from = ids.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  [ids[from], ids[to]] = [ids[to] as string, ids[from] as string];
  return ids;
}

function applyOne(lager: Lager, op: Op, by: string, now: number): Lager {
  // TypeScript can't pair a member of the union with its entry in the table, hence the cast.
  return (STEPS[op.op] as Step<Op['op']>)(lager, op as never, { updated: now, by });
}

/** The service's answer, checked enough that a broken one can't break the panel. */
export function isLager(value: unknown): value is Lager {
  const lager = value as Lager | null;
  return (
    typeof lager === 'object' &&
    lager !== null &&
    typeof lager.version === 'number' &&
    typeof lager.copper === 'number' &&
    Array.isArray(lager.groups) &&
    Array.isArray(lager.items)
  );
}

const isRarity = (value: unknown): value is Rarity => (RARITIES as readonly unknown[]).includes(value);

/**
 * The service's answer with a rarity on every item: a service from before rarities sends none, and the panel and the
 * filter read `item.rarity` as '' or a rarity, never undefined.
 */
export function withRarities(lager: Lager): Lager {
  if (lager.items.every((item) => item.rarity === '' || isRarity(item.rarity))) return lager;
  return { ...lager, items: lager.items.map((item) => (isRarity(item.rarity) ? item : { ...item, rarity: '' })) };
}

/** An empty Lager, before the first answer. */
export const EMPTY_LAGER: Lager = { version: 0, copper: 0, goldNote: '', updated: 0, by: '', groups: [], items: [] };

/** Gold as people read it: "1,234.5" (copper shown as hundredths, without trailing zeros). */
export function goldText(copper: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: GOLD_DECIMALS }).format(copper / COPPER_PER_GOLD);
}

/** What the gold box asks for: a new total, or a change by an amount (in copper, negative to take away). */
export type GoldEntry = { to: number } | { by: number };

/**
 * What was typed into the gold box, or null. A plain amount is the new total; a leading + or − changes the gold by
 * that amount ("+50" after loot, "-20" after a purchase). Accepts "1234.5", "1234,5" (German) and
 * thousands marks the other way round ("1.234,5", "1,234.5"): the last dot or comma with one or two digits after it
 * is the decimal one.
 */
export function parseGold(text: string): GoldEntry | null {
  const plain = text.trim().replaceAll(' ', '').replaceAll('\u00a0', '').replaceAll('\u202f', '');
  // An optional sign (+, the hyphen, the minus sign or a dash a phone's keyboard makes of it), then digits with dots or
  // commas, and at most two digits after the last mark.
  // Try it: https://regex101.com/?regex=%5E(%5B%2B%5C-%E2%88%92%E2%80%93%5D)%3F(%5Cd%5B%5Cd.%2C%5D*%3F)(%3F%3A%5B.%2C%5D(%5Cd%7B1%2C2%7D))%3F%24&testString=-1.234%2C5
  const match = /^([+\-−–])?(\d[\d.,]*?)(?:[.,](\d{1,2}))?$/.exec(plain);
  if (!match) return null;
  // The thousands marks out: "1.234" is "1234". Try it: https://regex101.com/?regex=%5B.%2C%5D&testString=1.234
  const whole = Number((match[2] ?? '').replace(/[.,]/g, ''));
  const cents = Number((match[3] ?? '').padEnd(GOLD_DECIMALS, '0'));
  const copper = whole * COPPER_PER_GOLD + cents;
  if (!Number.isSafeInteger(copper) || copper > LAGER_LIMITS.copper) return null;
  const sign = match[1];
  if (!sign) return { to: copper };
  return { by: sign === '+' ? copper : -copper };
}

/** The file an import reads: what the panel's "Import a list" accepts (the group's list was made into one). */
export interface LagerFile {
  copper?: number;
  goldNote?: string;
  groups: {
    name: string;
    kind: GroupKind;
    items: { name: string; count?: number; place?: string; note?: string; rarity?: string }[];
  }[];
}

/**
 * The ops that put a list file into the Lager, with new ids, or null when the file isn't one. Texts are cut to the
 * service's limits rather than refused: a long item text shouldn't stop the whole import. A list longer than a Lager can
 * be is refused; one that takes several requests isn't (LagerStore.importList).
 */
export function importOps(value: unknown, newId: () => string): Op[] | null {
  const file = value as LagerFile | null;
  if (typeof file !== 'object' || file === null || !Array.isArray(file.groups)) return null;
  const text = (input: unknown, max: number) => (typeof input === 'string' ? input.trim().slice(0, max) : '');
  const groupOps = file.groups.map((group): Op[] | null => {
    const name = text(group?.name, LAGER_LIMITS.groupName);
    if (!name || (group.kind !== 'place' && group.kind !== 'count') || !Array.isArray(group.items)) return null;
    const id = newId();
    const items = group.items
      .filter((item) => text(item?.name, LAGER_LIMITS.itemName))
      .map((item): Op => ({
        op: 'add',
        id: newId(),
        group: id,
        name: text(item.name, LAGER_LIMITS.itemName),
        count: Number.isSafeInteger(item.count) ? clamp(item.count as number, LAGER_LIMITS.count) : 1,
        place: group.kind === 'place' ? text(item.place, LAGER_LIMITS.place) || IN_LAGER : '',
        note: text(item.note, LAGER_LIMITS.note),
        // Only a rarity the service takes; anything else in the file is left out rather than failing the import.
        ...(isRarity(item.rarity) ? { rarity: item.rarity } : {}),
      }));
    return [{ op: 'addGroup', id, name, kind: group.kind }, ...items];
  });
  if (groupOps.some((ops) => ops === null)) return null;
  const ops: Op[] = groupOps.flatMap((group) => group ?? []);
  if (Number.isSafeInteger(file.copper))
    ops.push({ op: 'gold', to: clamp(file.copper as number, LAGER_LIMITS.copper) });
  if (typeof file.goldNote === 'string') ops.push({ op: 'goldNote', note: text(file.goldNote, LAGER_LIMITS.goldNote) });
  const items = ops.filter((op) => op.op === 'add').length;
  const fits = file.groups.length <= LAGER_LIMITS.groups && items <= LAGER_LIMITS.items;
  return ops.length && fits ? ops : null;
}

const utf8 = new TextEncoder();

/** The bytes of these notes together, as the service counts them against `LAGER_LIMITS.notes`. */
export const noteBytes = (entries: readonly { note: string }[]): number =>
  entries.reduce((sum, { note }) => sum + utf8.encode(note).length, 0);

/**
 * The most text one request of a long list carries: with letters that take three bytes each it still stays under what
 * the service takes in one (12 MiB).
 */
const REQUEST_CHARS = 3_000_000;

/** The ops in as many requests as they need, in their order: a group comes before what goes into it. */
export function inRequests(ops: readonly Op[], maxOps: number = LAGER_LIMITS.ops, maxChars = REQUEST_CHARS): Op[][] {
  const requests: Op[][] = [];
  let chars = 0;
  for (const op of ops) {
    const more = JSON.stringify(op).length;
    const last = requests.at(-1);
    if (last && last.length < maxOps && chars + more <= maxChars) {
      last.push(op);
      chars += more;
    } else {
      requests.push([op]);
      chars = more;
    }
  }
  return requests;
}

/**
 * The whole Lager as a list file, the same kind "Import a list" reads: a copy outside the service, so
 * a group removed by mistake can be imported again into an empty Lager. Who changed what and when stays behind.
 */
export function lagerFile(lager: Lager): LagerFile {
  return {
    copper: lager.copper,
    goldNote: lager.goldNote,
    groups: lager.groups.map((group) => ({
      name: group.name,
      kind: group.kind,
      items: lager.items
        .filter((item) => item.group === group.id)
        .map(({ name, count, place, note, rarity }) =>
          group.kind === 'place' ? { name, count, place, note, ...(rarity ? { rarity } : {}) } : { name, count, note },
        ),
    })),
  };
}

/** The copy's file name, with the day: "mpmb-web-lager-2026-11-16.json". */
export const lagerFileName = (now = new Date()): string => `mpmb-web-lager-${localDay(now)}.json`;
