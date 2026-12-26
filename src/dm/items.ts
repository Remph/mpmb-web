// What a magic item handed out from the DM view says about itself: found by its name in the list that MPMB and the game
// master's add-on scripts make (engine/script-items.ts), then sent along with the hand-out.
import type { FullText, ListedMagicItem, MagicItemDetail, MagicItemFields } from '../engine/magic-item-text.ts';
import type { ScriptItems } from '../engine/script-items.ts';
import { filledItem } from '../lager/mpmb-item.ts';
import { OFFER_LIMITS } from '../offers/protocol.ts';
import type { Rarity } from '../lager/protocol.ts';
import { readSpells } from './spells.ts';

/** What goes along with a hand-out. */
export interface HandOutText {
  name: string;
  rarity: Rarity | '';
  note: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
/** A table: rows of cells. */
const isTable = (value: unknown): value is string[][] =>
  Array.isArray(value) && value.every((row) => Array.isArray(row) && row.every(isText));

/** The rules text without what is neither a paragraph nor a table. */
function fullText(value: unknown): FullText | undefined {
  if (isText(value)) return value;
  return Array.isArray(value)
    ? value.filter((part): part is string | string[][] => isText(part) || isTable(part))
    : undefined;
}

const TEXT_FIELDS = ['name', 'type', 'rarity', 'prerequisite', 'descriptionLong', 'description'] as const;

/** An item's (or a version's) fields, each only when it is what it should be. */
function fieldsOf(value: Record<string, unknown>): MagicItemFields {
  const full = fullText(value.descriptionFull);
  return {
    ...Object.fromEntries(TEXT_FIELDS.filter((key) => isText(value[key])).map((key) => [key, value[key]])),
    ...(typeof value.attunement === 'boolean' ? { attunement: value.attunement } : {}),
    ...(full === undefined ? {} : { descriptionFull: full }),
  };
}

function listedItem(value: unknown): ListedMagicItem[] {
  if (!isRecord(value) || !isText(value.name) || !value.name.trim()) return [];
  const choices = Array.isArray(value.choices) ? [...new Set(value.choices.filter(isText))] : [];
  const versions = isRecord(value.versions) ? value.versions : {};
  const versionOf = (choice: string) => (Object.hasOwn(versions, choice) ? versions[choice] : null);
  return [
    {
      ...fieldsOf(value),
      name: value.name,
      choices,
      versions: Object.fromEntries(
        choices.map((choice) => {
          const version = versionOf(choice);
          return [choice, isRecord(version) ? fieldsOf(version) : {}];
        }),
      ),
      version: null,
      added: value.added === true,
    },
  ];
}

/**
 * What the engine answered about the items and spells (engine/script-items.ts), as the DM view can rely on it. The
 * scripts it ran are anyone's, and an item in them can be anything: one without a name in letters is left out, so the
 * others stay usable, and of two with the same name the first counts (the lists go by name, and so does findItem).
 * Throws when the answer isn't a list of items at all.
 */
export function readItems(answer: unknown): ScriptItems {
  if (!isRecord(answer) || !Array.isArray(answer.items)) throw new Error('The engine gave no list of items');
  const seen = new Set<string>();
  const isFirst = ({ name, added }: ListedMagicItem): boolean => {
    const key = `${added ? 'script' : 'mpmb'}:${name}`;
    return !seen.has(key) && Boolean(seen.add(key));
  };
  return {
    items: answer.items.flatMap(listedItem).filter(isFirst),
    spells: readSpells(answer.spells),
    broken: Array.isArray(answer.broken) ? answer.broken.filter(isText) : [],
  };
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
