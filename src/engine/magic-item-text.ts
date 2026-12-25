// One magic item's full entry from MPMB's MagicItemsList, for the Lager: its rules text and its versions. The
// magic item drop-down's list (gear.ts) carries only names and short descriptions, because the Build screen reads
// it often; the long texts of every item would make each of those reads far larger, so this reads one item when a
// player has chosen it.
import { similarName, type KnownName } from './similar-names.ts';

/** MPMB's descriptionFull: one text, or paragraphs; a paragraph that is an array is a table (rows of cells). */
export type FullText = string | (string | string[][])[];

/** What an entry (or one of its versions) says about itself; a version leaves out what it shares with the item. */
export interface MagicItemFields {
  name?: string;
  type?: string;
  rarity?: string;
  attunement?: boolean;
  /** Who can use it ("Requires Attunement by a Cleric, Druid, or Paladin"); the rules text doesn't repeat it. */
  prerequisite?: string;
  /** The rules text as the book has it. */
  descriptionFull?: FullText;
  /** A shorter text MPMB writes when there is room for more than `description`. */
  descriptionLong?: string;
  /** MPMB's short text, the one its PDF puts in the item's field. */
  description?: string;
}

export interface MagicItemDetail extends MagicItemFields {
  name: string;
  /** MPMB's version names ("+1 Armor (Rare)"), in its order; empty for an item without versions. */
  choices: string[];
  /** Each version's own fields, by its name in `choices`. */
  versions: Record<string, MagicItemFields>;
  /** The version whose name was asked for (a version's own name, "Armor +1"), or null. */
  version: string | null;
}

/** ES5, next to MPMB's scripts: `detail` makes a MagicItemDetail from an entry of MagicItemsList. */
const DETAIL = `  var text = function (v) { return typeof v === "string" ? v : undefined; };
  var full = function (v) {
    if (typeof v === "string") return v;
    if (!isArray(v)) return undefined;
    var out = [];
    for (var i = 0; i < v.length; i++) {
      var p = v[i];
      if (typeof p === "string") { out.push(p); continue; }
      if (!isArray(p)) continue;
      var rows = [];
      for (var r = 0; r < p.length; r++) {
        if (!isArray(p[r])) continue;
        var cells = [];
        for (var c = 0; c < p[r].length; c++) cells.push(String(p[r][c]));
        rows.push(cells);
      }
      out.push(rows);
    }
    return out;
  };
  var fields = function (o) {
    return {
      name: text(o.name), type: text(o.type), rarity: text(o.rarity),
      attunement: o.attunement === undefined ? undefined : Boolean(o.attunement),
      prerequisite: text(o.prerequisite),
      descriptionFull: full(o.descriptionFull), descriptionLong: text(o.descriptionLong),
      description: text(o.description)
    };
  };
  var detail = function (key, mi, version) {
    var out = fields(mi);
    out.choices = [];
    out.versions = {};
    out.version = version;
    var choices = isArray(mi.choices) ? mi.choices : [];
    for (var i = 0; i < choices.length; i++) {
      var choice = String(choices[i]);
      out.choices.push(choice);
      var v = mi[choice.toLowerCase()];
      out.versions[choice] = v && typeof v === "object" ? fields(v) : {};
    }
    return out;
  };`;

/**
 * Runs in the sheet and returns the entry whose name (or one of whose versions' names) is `name`, ignoring case,
 * among the items the chosen sources allow, as JSON; "null" when there is none. ES5, next to MPMB's scripts.
 */
export const magicItemScript = (name: string): string => `(function () {
  var wanted = String(${JSON.stringify(name)}).toLowerCase();
${DETAIL}
  var byVersion = null;
  for (var key in MagicItemsList) {
    var mi = MagicItemsList[key];
    if (!mi || !mi.name || testSource(key, mi, "magicitemExcl")) continue;
    if (String(mi.name).toLowerCase() === wanted) return JSON.stringify(detail(key, mi, null));
    if (byVersion || !isArray(mi.choices)) continue;
    for (var c = 0; c < mi.choices.length; c++) {
      var v = mi[String(mi.choices[c]).toLowerCase()];
      if (v && v.name && String(v.name).toLowerCase() === wanted) byVersion = detail(key, mi, String(mi.choices[c]));
    }
  }
  return JSON.stringify(byVersion);
})()`;

/**
 * Runs in the sheet and returns the names of the items the chosen sources allow, and of their versions, as JSON
 * (KnownName[]), to find the one a player's own spelling means (similar-names.ts).
 */
export const MAGIC_ITEM_NAMES_SCRIPT = `(function () {
  var out = [];
  for (var key in MagicItemsList) {
    var mi = MagicItemsList[key];
    if (!mi || !mi.name || testSource(key, mi, "magicitemExcl")) continue;
    var item = String(mi.name);
    out.push({ item: item, name: item, find: item });
    if (typeof mi.nameAlt === "string") out.push({ item: item, name: mi.nameAlt, find: item });
    if (!isArray(mi.choices)) continue;
    for (var c = 0; c < mi.choices.length; c++) {
      var choice = String(mi.choices[c]).toLowerCase();
      var v = mi[choice];
      if (!v || !v.name || testSource(key + "-" + choice, v, "magicitemExcl")) continue;
      out.push({ item: item, name: String(v.name), find: String(v.name) });
      if (typeof v.nameAlt === "string") out.push({ item: item, name: v.nameAlt, find: String(v.name) });
    }
  }
  return JSON.stringify(out);
})()`;

/**
 * Runs in the sheet and returns every entry of the list as JSON, also those of sources the sheet leaves out: the game
 * master, who reads the whole list, has no character whose sources would count.
 */
export const ALL_MAGIC_ITEMS_SCRIPT = `(function () {
${DETAIL}
  var out = [];
  for (var key in MagicItemsList) {
    var mi = MagicItemsList[key];
    if (!mi || !mi.name) continue;
    var item = detail(key, mi, null);
    item.added = !Base_MagicItemsList[key];
    out.push(item);
  }
  return JSON.stringify(out);
})()`;

/** An item of the whole list. */
export interface ListedMagicItem extends MagicItemDetail {
  /** An add-on script brought it; MPMB's own list doesn't have it. */
  added: boolean;
}

export function readMagicItems(json: unknown): ListedMagicItem[] {
  if (typeof json !== 'string') throw new Error('The sheet gave no magic items');
  return JSON.parse(json) as ListedMagicItem[];
}

/** The item whose name is most like a name MPMB doesn't know. */
export interface SimilarMagicItem {
  item: MagicItemDetail;
  /** The unknown name only misspells or shortens the item's, or its version's (SimilarName). */
  sameWords: boolean;
}

/** Finds the item (or version) most like `name`; null when none is. `run` runs a script in the sheet. */
export function similarMagicItem(run: (script: string) => unknown, name: string): SimilarMagicItem | null {
  const names = run(MAGIC_ITEM_NAMES_SCRIPT);
  if (typeof names !== 'string') throw new Error('The sheet gave no magic item names');
  const similar = similarName(name, JSON.parse(names) as KnownName[]);
  const item = similar && readMagicItem(run(magicItemScript(similar.known.find)));
  return item && { item, sameWords: similar.sameWords };
}

export function readMagicItem(json: unknown): MagicItemDetail | null {
  if (typeof json !== 'string') throw new Error('The sheet gave no magic item');
  return JSON.parse(json) as MagicItemDetail | null;
}
