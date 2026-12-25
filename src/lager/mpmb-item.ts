// Filling a Lager item from MPMB's magic item list: the rarity word, the note's text and an item's versions,
// from what the sheet reads of MagicItemsList (engine/magic-item-text.ts).
import type { MagicItemEntry } from '../engine/gear.ts';
import type { FullText, MagicItemDetail, MagicItemFields, SimilarMagicItem } from '../engine/magic-item-text.ts';
import { LAGER_LIMITS, RARITIES, type Rarity } from './protocol.ts';

/**
 * MPMB's rarity as one of the Lager's words: the longest word it starts with ("Very Rare" is very rare, "Uncommon
 * (+1)" uncommon); anything else ("Varies") has none. A range of rarities ("Uncommon (+1), Rare (+2) …", as an
 * add-on script may write it for an item with versions) has none either: the first word is only the weakest version.
 */
export function rarityOf(mpmb: string | undefined): Rarity | '' {
  const text = (mpmb ?? '').trim().toLowerCase();
  const first = RARITIES.filter((word) => text.startsWith(word)).reduce<Rarity | ''>(
    (best, word) => (word.length > best.length ? word : best),
    '',
  );
  const rest = text.slice(first.length);
  return first && RARITIES.some((word) => new RegExp(`\\b${word}\\b`).test(rest)) ? '' : first;
}

/** MPMB marks emphasis with * and ** in its texts; the note is plain text. */
const plain = (text: string): string => text.replaceAll('*', '');

/** MPMB's rules text as plain paragraphs: a table's rows go one per line, their cells joined by " | ". */
function fullText(full: FullText): string {
  if (typeof full === 'string') return plain(full);
  return full
    .map((part) => (typeof part === 'string' ? plain(part) : part.map((row) => plain(row.join(' | '))).join('\n')))
    .filter((part) => part.trim())
    .join('\n\n');
}

/** What the Lager takes from an item, or from one of its versions. */
export interface FilledItem {
  name: string;
  rarity: Rarity | '';
  /** The note: "Wondrous Item, uncommon (requires attunement)", a blank line, the rules text. */
  note: string;
  /** Only the rules text, to tell whether a note already holds it. */
  text: string;
}

/** A version's field, else the item's own. */
const merged = (item: MagicItemDetail, version: MagicItemFields | undefined): MagicItemFields => {
  const own = Object.entries(version ?? {}).filter(([, value]) => value !== undefined && value !== null);
  return { ...item, ...(Object.fromEntries(own) as MagicItemFields) };
};

/** What it takes to use the item, in brackets: who can attune in MPMB's words, which the rules text doesn't repeat. */
function needs({ attunement, prerequisite = '' }: MagicItemFields): string {
  const who = prerequisite.trim();
  const said = /attunement/i.test(who);
  const all = [attunement && !said ? 'requires attunement' : '', who && who.charAt(0).toLowerCase() + who.slice(1)];
  const words = all.filter(Boolean).join('; ');
  return words ? ` (${words})` : '';
}

/** Marks a text that goes on in the book. */
export const GOES_ON = '…';

/**
 * The text within `room` characters: whole paragraphs (or table rows), then "…". Where that would lose more than half
 * of the room (a script may have all its text in one paragraph under the first line), it ends at a word instead.
 */
function cutAt(text: string, room: number): string {
  if (text.length <= room) return text.trim();
  const short = text.slice(0, room - GOES_ON.length - 1);
  const paragraph = short.lastIndexOf('\n');
  if (paragraph > short.length / 2) return `${short.slice(0, paragraph).trim()}\n${GOES_ON}`;
  const word = short.lastIndexOf(' ');
  return `${(word > paragraph ? short.slice(0, word) : short).trim()} ${GOES_ON}`;
}

/**
 * The item as the Lager fills it in; with `choice` (one of the item's versions) as that version: its own name
 * (else "Item (version)"), and its rarity and text where it has them. A note longer than `room` is cut (cutAt).
 */
export function filledItem(
  item: MagicItemDetail,
  choice: string | null = null,
  room: number = LAGER_LIMITS.note,
): FilledItem {
  const version = choice !== null && item.choices.includes(choice) ? item.versions[choice] : undefined;
  const fields = version ? merged(item, version) : item;
  const name = (version ? version.name || `${item.name} (${choice})` : item.name).slice(0, LAGER_LIMITS.itemName);
  const rarity = rarityOf(fields.rarity);
  const text = (
    fields.descriptionFull !== undefined
      ? fullText(fields.descriptionFull)
      : plain(fields.descriptionLong ?? fields.description ?? '')
  ).trim();
  const head = [fields.type?.trim() ?? '', rarity].filter(Boolean).join(', ').concat(needs(fields)).trim();
  const note = cutAt([head, text].filter(Boolean).join('\n\n'), room);
  return { name, rarity, note, text };
}

/**
 * Spaces and line breaks don't count when looking for MPMB's text in a note the player may have retyped: each run
 * of white space becomes one space ("a \n\n b" becomes "a b"; "ab" has none and stays as it is).
 * https://regex101.com/?regex=%5Cs%2B&flags=g&testString=a%20%0A%0A%20b%0Aab
 */
const squeezed = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** Whether a note already holds MPMB's text (true when MPMB has none to add). */
export const noteHasText = (note: string, text: string): boolean =>
  !text.trim() || squeezed(note).includes(squeezed(text));

/** The note after "Fill in": MPMB's note after the player's own, a blank line between; MPMB's alone if empty. */
export function noteWith(note: string, filled: FilledItem): string {
  const own = note.trim();
  return (own ? `${own}\n\n${filled.note}` : filled.note).slice(0, LAGER_LIMITS.note);
}

/**
 * MPMB's magic items, read from the open character's sheet: the list (its sources and add-on scripts) and one
 * item's full entry. Each is null when the sheet can't give it.
 */
export interface MpmbMagicItems {
  /** False while the sheet is opening or read only: then no read gives anything. */
  readonly available: boolean;
  list: () => Promise<MagicItemEntry[] | null>;
  item: (name: string) => Promise<MagicItemDetail | null>;
  /** For a name `item` doesn't know: the item whose name is most like it. */
  similar: (name: string) => Promise<SimilarMagicItem | null>;
}
