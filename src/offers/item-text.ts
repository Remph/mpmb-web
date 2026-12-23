// What a handed-out item does, read from MPMB's magic item list in the character open on this device, for an offer that
// came with its name alone or with a text cut short: each player's sheet knows the items its sources allow (homebrew
// only where its script is imported there).
import type { MagicItemDetail } from '../engine/magic-item-text.ts';
import { filledItem } from '../lager/mpmb-item.ts';
import type { Rarity } from '../lager/protocol.ts';

export interface OfferItemText {
  rarity: Rarity | '';
  attunement: boolean;
  /** Who can use it, in MPMB's words ("Requires Attunement by a Wizard"); empty when anyone can. */
  prerequisite: string;
  /** MPMB's rules text as plain paragraphs; empty when the entry has none. */
  text: string;
}

/** The entry as the offer windows show it; a version asked for by its own name ("Armor +1") as that version. */
export function offerItemText(detail: MagicItemDetail): OfferItemText {
  const filled = filledItem(detail, detail.version);
  const version = detail.version === null ? undefined : detail.versions[detail.version];
  return {
    rarity: filled.rarity,
    attunement: Boolean(version?.attunement ?? detail.attunement),
    prerequisite: (version?.prerequisite ?? detail.prerequisite ?? '').trim(),
    text: filled.text,
  };
}
