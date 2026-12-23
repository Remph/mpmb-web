// What a magic item handed out from the DM view says about itself: found by its name in the list that MPMB and the game
// master's add-on scripts make (engine/script-items.ts), then sent along with the hand-out.
import type { ListedMagicItem, MagicItemDetail } from '../engine/magic-item-text.ts';
import { filledItem } from '../lager/mpmb-item.ts';
import { OFFER_LIMITS } from '../offers/protocol.ts';
import type { Rarity } from '../lager/protocol.ts';

/** What goes along with a hand-out. */
export interface HandOutText {
  name: string;
  rarity: Rarity | '';
  note: string;
}

/**
 * A name as typed on any keyboard: an iPad writes a curly apostrophe where the script has a straight one, and spaces
 * and capitals don't count.
 */
const plainName = (name: string): string =>
  name
    .replace(/[‘’´`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * The item with this name, or the item one of whose versions has it (`version`): by the version's own name ("Armor +1")
 * or as the app calls one without ("Item (version)"). A script's item comes before one of MPMB's with the same name.
 */
export function findItem(items: readonly ListedMagicItem[], name: string): MagicItemDetail | null {
  const wanted = plainName(name);
  if (!wanted) return null;
  const order = [...items.filter((item) => item.added), ...items.filter((item) => !item.added)];
  const whole = order.find((item) => plainName(item.name) === wanted);
  if (whole) return whole;
  const named = (item: ListedMagicItem) =>
    item.choices.find((choice) => plainName(filledItem(item, choice).name) === wanted) ?? null;
  const item = order.find((one) => named(one) !== null);
  return item ? { ...item, version: named(item) } : null;
}

/** The item as it is handed out, as one of its versions with `choice`. */
export function handOutText(item: MagicItemDetail, choice: string | null): HandOutText {
  const { name, rarity, note } = filledItem(item, choice, OFFER_LIMITS.note);
  return { name, rarity, note };
}
