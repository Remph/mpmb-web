// Moving items between the open character's sheet and the Lager. Take puts a Lager item into the sheet's magic
// items and marks it as carried by the character; Store takes items out of the sheet and puts them in the Lager.
// Pure: the Lager ops and the sheet's steps are made here, the panel sends them (the Lager first, so a change that
// doesn't reach the service leaves the sheet as it was).
import { freeMagicRow, magicItemField } from '../build/magic-items.ts';
import { linesOf, readInventory, type GearItem, type Inventory, type MagicItem } from '../play/read.ts';
import type { Step } from '../session/types.ts';
import type { FieldViews } from '../worker/views.ts';
import { IN_LAGER, LAGER_LIMITS, sameName, type Lager, type LagerItem, type Op } from './lager.ts';

/** The open character's sheet, as the Lager panel needs it for Take and Store. */
export interface LagerSheet {
  /** The character's id, so a change that waited for the service still goes to the sheet it was made for. */
  id: string;
  /** The character's name: their items' place in the Lager ('' while the sheet has none). */
  name: string;
  fields: FieldViews;
  inventory: Inventory;
  /** The sheet can't change now (read only, busy). */
  disabled: boolean;
  /** Makes the steps on that character's sheet; its fields once MPMB is done, or null when it isn't open any more. */
  change: (id: string, steps: Step[]) => Promise<FieldViews | null>;
}

/** The place a character's items have in the Lager: the character's name, as short as the Lager keeps places. */
export const placeName = (name: string): string => name.trim().slice(0, LAGER_LIMITS.place);

/** Whether an item's place is this character (places are typed by hand, so case and spaces don't count). */
export const carriedBy = (item: LagerItem, character: string): boolean =>
  character.trim() !== '' && sameName(item.place, placeName(character));

/** A move between the sheet and the Lager: the Lager's ops, then the sheet's steps. */
export interface Move {
  ops: Op[];
  steps: Step[];
  /** Take only: the item as it was and the sheet's row it went into, for afterTake. */
  taken?: { item: LagerItem; row: number };
}

/**
 * Take: the item into the sheet's first free magic item row (MPMB fills in the rest, like a pick from its list), and
 * its place in the Lager becomes the character. Null when every magic item row is taken.
 */
export function takeItem(item: LagerItem, fields: FieldViews, character: string): Move | null {
  const row = freeMagicRow(fields);
  if (row === null) return null;
  return {
    taken: { item, row },
    ops: [{ op: 'set', id: item.id, place: placeName(character) }],
    // Cancelable: a question MPMB asks while it applies the item (which version?) and the player cancels means the
    // row stays empty, as in the magic item picker.
    steps: [{ edit: magicItemField(row), text: item.name, cancelable: true }],
  };
}

/**
 * After Take, once MPMB is done with the item: what the Lager still has to follow. The row stayed empty when MPMB
 * refused the item (a second one of its kind) or the player closed its question, so the item goes back to where it
 * was. MPMB may also have named the item after the player's answer ("Flame Tongue" became "Flame Tongue Longsword");
 * the Lager takes that name over, or Store wouldn't find the item on the sheet again.
 */
export function afterTake(
  { item, row }: NonNullable<Move['taken']>,
  fields: FieldViews,
  lager: Lager,
  character: string,
): Op[] {
  const now = lager.items.find((entry) => entry.id === item.id);
  // Stored again, or moved by someone else meanwhile: theirs is the newer word.
  if (!now || !carriedBy(now, character)) return [];
  const magic = readInventory(fields).magicItems.find((entry) => entry.row === row);
  if (!magic) return [{ op: 'set', id: item.id, place: item.place || IN_LAGER }];
  return sameName(magic.name, now.name) ? [] : [{ op: 'set', id: item.id, name: entryName(magic) }];
}

/** The sheet's magic item an item in the Lager stands for, by its name. */
export const onSheet = (item: LagerItem, inventory: Inventory): MagicItem | null =>
  inventory.magicItems.find((magic) => sameName(magic.name, item.name)) ?? null;

/** Store, from an item the character carries: back to the Lager, and off the sheet when it is there by this name. */
export function storeBack(item: LagerItem, inventory: Inventory): Move {
  const magic = onSheet(item, inventory);
  return {
    ops: [{ op: 'set', id: item.id, place: IN_LAGER }],
    steps: magic ? emptyRow({ kind: 'magic', item: magic }) : [],
  };
}

/** What can be stored: the sheet's magic items and its gear rows. */
export type StorePick = { kind: 'magic'; item: MagicItem } | { kind: 'gear'; item: GearItem };

/** The sheet's items that can go to the Lager: every magic item, every named gear row that isn't used up (0 left). */
export function storable(inventory: Inventory): StorePick[] {
  return [
    ...inventory.magicItems.map((item): StorePick => ({ kind: 'magic', item })),
    ...inventory.gear
      .filter((item) => item.name.trim() && (item.amount ?? 1) > 0)
      .map((item): StorePick => ({ kind: 'gear', item })),
  ];
}

/** Names for the groups Store makes when the Lager has none of the kind it needs. */
export interface NewGroupNames {
  magic: string;
  gear: string;
}

/** Where a picked item lands: a Lager item to change, or the group a new one goes into. */
export type Landing = { item: LagerItem } | { group: string | null };

/**
 * Where an item from the sheet lands in the Lager. A magic item the Lager lists with this character goes back to the
 * Lager; else a new entry in the first magic item group. Gear joins a material of the same name (one more of it), else
 * a new one in the first count group. `group: null` means a group of that kind has to be made first.
 * `taken` holds the Lager items other picked magic items already go back to: with two of the same name on the sheet
 * and one in the Lager, the second is a new entry, not lost in the first.
 */
export function landing(
  pick: StorePick,
  lager: Lager,
  character: string,
  taken: ReadonlySet<string> = new Set(),
): Landing {
  const kind = pick.kind === 'magic' ? 'place' : 'count';
  const groups = lager.groups.filter((group) => group.kind === kind);
  const inGroup = (item: LagerItem): boolean => groups.some((group) => group.id === item.group);
  const match = lager.items.find(
    (item) =>
      inGroup(item) &&
      sameName(item.name, pick.item.name) &&
      (pick.kind === 'gear' || (carriedBy(item, character) && !taken.has(item.id))),
  );
  if (match) return { item: match };
  return { group: groups[0]?.id ?? null };
}

/**
 * How many of a gear row go to the Lager: its count, or one when the row has none (empty, or "a few"). Whole, as the
 * service refuses the entire request over a "1.5".
 */
export const amountOf = (item: GearItem): number =>
  Math.min(Math.max(1, Math.round(item.amount ?? 1)), LAGER_LIMITS.count);

/**
 * Store: the Lager's ops for the picked items (making a magic item or gear group first where the Lager has none),
 * and the sheet's steps that empty their rows.
 */
export function storeItems(
  picks: readonly StorePick[],
  lager: Lager,
  character: string,
  names: NewGroupNames,
  newId: () => string,
): Move {
  const ops: Op[] = [];
  const made: Partial<Record<StorePick['kind'], string>> = {};
  const groupFor = (kind: StorePick['kind']): string => {
    const known = made[kind];
    if (known) return known;
    const id = newId();
    made[kind] = id;
    ops.push({
      op: 'addGroup',
      id,
      name: kind === 'magic' ? names.magic : names.gear,
      kind: kind === 'magic' ? 'place' : 'count',
    });
    return id;
  };
  const back = new Set<string>();
  /** New materials by name: a second gear row of the same name counts up the first one's entry. */
  const added = new Map<string, string>();
  picks.forEach((pick) => {
    const target = landing(pick, lager, character, back);
    if (pick.kind === 'magic' && 'item' in target) {
      back.add(target.item.id);
      ops.push({ op: 'set', id: target.item.id, place: IN_LAGER });
      return;
    }
    const key = pick.item.name.trim().toLowerCase();
    const known = pick.kind === 'gear' ? ('item' in target ? target.item.id : added.get(key)) : undefined;
    if (pick.kind === 'gear' && known !== undefined) {
      ops.push({ op: 'count', id: known, by: amountOf(pick.item) });
      return;
    }
    const group = ('group' in target ? target.group : null) ?? groupFor(pick.kind);
    const id = newId();
    if (pick.kind === 'gear') added.set(key, id);
    ops.push(newEntry(pick, group, id));
  });
  return { ops, steps: picks.flatMap(emptyRow) };
}

/** A sheet item's name as the Lager keeps it. */
const entryName = (item: MagicItem | GearItem): string => item.name.trim().slice(0, LAGER_LIMITS.itemName).trim();

function newEntry(pick: StorePick, group: string, id: string): Op {
  const name = entryName(pick.item);
  if (pick.kind === 'gear') return { op: 'add', id, group, name, count: amountOf(pick.item), place: '', note: '' };
  return {
    op: 'add',
    id,
    group,
    name,
    count: 1,
    place: IN_LAGER,
    // The sheet's line breaks are Acrobat's ("\r"); the Lager shows a note's first line by "\n".
    note: linesOf(pick.item.description).join('\n').trim().slice(0, LAGER_LIMITS.note),
    rarity: pick.item.rarity,
  };
}

/**
 * The steps that empty a stored item's row on the sheet. Without its name MPMB takes back all it wrote for an item it
 * knows, but it leaves the row of one it doesn't know (homebrew typed by hand) as it is: text, weight, note and
 * attunement would stay behind and show under the next item that lands there. So they are emptied too.
 */
function emptyRow(pick: StorePick): Step[] {
  if (pick.kind === 'magic') {
    const { row, attuned } = pick.item;
    return [
      ...(attuned ? [{ click: `Extra.Magic Item Attuned ${row}` }] : []),
      { edit: magicItemField(row), text: '' },
      { edit: `Extra.Magic Item Description ${row}`, text: '' },
      { edit: `Extra.Magic Item Note ${row}`, text: '' },
      // An empty row weighs "0" on MPMB's blank sheet.
      { edit: `Extra.Magic Item Weight ${row}`, text: '0' },
    ];
  }
  const { nameField, amountField, weightField, locationField } = pick.item;
  return [nameField, amountField, weightField, locationField].map((edit) => ({ edit, text: '' }));
}
