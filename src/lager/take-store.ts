// Moving items between the open character's sheet and the Lager. Take puts a Lager item into the sheet's magic
// items and marks it as carried by the character; Store takes items out of the sheet and puts them in the Lager.
// Pure: the Lager ops and the sheet's steps are made here, the panel sends them (the Lager first, so a change that
// doesn't reach the service leaves the sheet as it was).
import { freeMagicRow, magicItemField } from '../build/magic-items.ts';
import type { GearItem, Inventory, MagicItem } from '../play/read.ts';
import type { Step } from '../session/types.ts';
import type { FieldViews } from '../worker/views.ts';
import { IN_LAGER, LAGER_LIMITS, type Lager, type LagerItem, type Op } from './lager.ts';

/** The open character's sheet, as the Lager panel needs it for Take and Store. */
export interface LagerSheet {
  /** The character's name: their items' place in the Lager ('' while the sheet has none). */
  name: string;
  fields: FieldViews;
  inventory: Inventory;
  /** The sheet can't change now (read only, busy). */
  disabled: boolean;
  change: (steps: Step[]) => void;
}

/** The place a character's items have in the Lager: the character's name, as short as the Lager keeps places. */
export const placeName = (name: string): string => name.trim().slice(0, LAGER_LIMITS.place);

/** Whether an item's place is this character (places are typed by hand, so case and spaces don't count). */
export const carriedBy = (item: LagerItem, character: string): boolean =>
  character !== '' && item.place.trim().toLowerCase() === character.trim().toLowerCase();

/**
 * Take: the item into the sheet's first free magic item row (MPMB fills in the rest, like a pick from its list), and
 * its place in the Lager becomes the character. Null when every magic item row is taken.
 */
export function takeItem(item: LagerItem, fields: FieldViews, character: string): { ops: Op[]; steps: Step[] } | null {
  const row = freeMagicRow(fields);
  if (row === null) return null;
  return {
    ops: [{ op: 'set', id: item.id, place: placeName(character) }],
    // Cancelable: a question MPMB asks while it applies the item (which version?) and the player cancels means the
    // row stays empty, as in the magic item picker.
    steps: [{ edit: magicItemField(row), text: item.name, cancelable: true }],
  };
}

/** What can be stored: the sheet's magic items and its gear rows. */
export type StorePick = { kind: 'magic'; item: MagicItem } | { kind: 'gear'; item: GearItem };

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The sheet's items that can go to the Lager: every magic item, every gear row with a name. */
export function storable(inventory: Inventory): StorePick[] {
  return [
    ...inventory.magicItems.map((item): StorePick => ({ kind: 'magic', item })),
    ...inventory.gear.filter((item) => item.name.trim()).map((item): StorePick => ({ kind: 'gear', item })),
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
 */
export function landing(pick: StorePick, lager: Lager, character: string): Landing {
  const kind = pick.kind === 'magic' ? 'place' : 'count';
  const groups = lager.groups.filter((group) => group.kind === kind);
  const inGroup = (item: LagerItem): boolean => groups.some((group) => group.id === item.group);
  const match = lager.items.find(
    (item) =>
      inGroup(item) && sameName(item.name, pick.item.name) && (pick.kind === 'gear' || carriedBy(item, character)),
  );
  if (match) return { item: match };
  return { group: groups[0]?.id ?? null };
}

/** How many of a gear row go to the Lager: its count, or one when the row has none (empty, or "a few"). */
const amountOf = (item: GearItem): number =>
  item.amount !== null && item.amount > 0 ? Math.min(item.amount, LAGER_LIMITS.count) : 1;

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
): { ops: Op[]; steps: Step[] } {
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
  picks.forEach((pick) => {
    const target = landing(pick, lager, character);
    if ('item' in target && pick.kind === 'magic') ops.push({ op: 'set', id: target.item.id, place: IN_LAGER });
    else if ('item' in target && pick.kind === 'gear') {
      ops.push({ op: 'count', id: target.item.id, by: amountOf(pick.item) });
    } else {
      const group = ('group' in target ? target.group : null) ?? groupFor(pick.kind);
      ops.push(newEntry(pick, group, newId()));
    }
  });
  return { ops, steps: picks.flatMap(emptyRow) };
}

function newEntry(pick: StorePick, group: string, id: string): Op {
  const name = pick.item.name.trim().slice(0, LAGER_LIMITS.itemName);
  if (pick.kind === 'gear') return { op: 'add', id, group, name, count: amountOf(pick.item), place: '', note: '' };
  return {
    op: 'add',
    id,
    group,
    name,
    count: 1,
    place: IN_LAGER,
    note: pick.item.description.trim().slice(0, LAGER_LIMITS.note),
    rarity: pick.item.rarity,
  };
}

/** The steps that empty a stored item's row on the sheet. */
function emptyRow(pick: StorePick): Step[] {
  if (pick.kind === 'magic') return [{ edit: magicItemField(pick.item.row), text: '' }];
  const { nameField, amountField, weightField, locationField } = pick.item;
  return [nameField, amountField, weightField, locationField].map((edit) => ({ edit, text: '' }));
}
