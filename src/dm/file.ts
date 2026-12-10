// The campaign file (M19 PR 1.5): the game master's own monsters, encounters (with their NPCs and treasure) and the
// party's names in one file. A copy to keep (the browser's storage can be cleared) and the way to bring a campaign
// to another device. JSON with a name and a version: version 1 held the own monsters only and still loads. A loaded
// file is read field by field: whatever else it holds is dropped, and a monster or encounter that isn't one is
// counted, not stored. The running fight stays out: it belongs to the device it runs on.
import { partyFrom, TREASURE_KINDS } from './encounter.ts';
import type { Encounter, EncounterMonster, Npc, Treasure } from './encounter.ts';
import { LAGER_LIMITS } from '../lager/lager.ts';
import { ABILITIES, DEFENCES, GROUP_KINDS } from './monster.ts';
import type { Defence, Entry, Group, GroupKind, Monster } from './monster.ts';

export const FILE_FORMAT = 'mpmb-web-dm';
export const FILE_VERSION = 2;

export interface DmFile {
  format: typeof FILE_FORMAT;
  version: number;
  saved: string;
  monsters: Monster[];
  encounters: Encounter[];
  party: string[];
}

/** What goes into a file: the area's own data as it is now. */
export interface Campaign {
  monsters: Monster[];
  encounters: Encounter[];
  party: string[];
}

export interface LoadedFile {
  monsters: Monster[];
  encounters: Encounter[];
  /** The party's names, or null when the file has none (a version 1 file): the party here stays. */
  party: string[] | null;
  /** Monsters and encounters in the file that couldn't be read. */
  skipped: number;
}

/** Why a file can't be loaded at all. */
export type FileProblem = 'notJson' | 'notOurs' | 'newer';

/** Texts in a file are cut at this length, so a broken or hostile file can't fill the browser's storage. */
const MAX_TEXT = 20_000;
const MAX_ITEMS = 200;
/** Month and day in a file name: "07". */
const DATE_DIGITS = 2;

/** The file's text, ready to download: the own monsters (never the SRD's, they come with the app), encounters, party. */
export function fileText(campaign: Campaign, now = new Date()): string {
  const file: DmFile = {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    saved: now.toISOString(),
    monsters: campaign.monsters.filter((m) => m.source === 'own'),
    encounters: campaign.encounters,
    party: campaign.party,
  };
  return JSON.stringify(file, null, 1);
}

/** "mpmb-web-campaign-2026-12-09.json", by the local date. */
export function fileName(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(DATE_DIGITS, '0');
  return `mpmb-web-campaign-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export type Obj = Record<string, unknown>;
export const isObj = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, MAX_TEXT) : '');
export const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
export const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, MAX_ITEMS) : []);
/** Six numbers or nulls, in ABILITIES order. */
const six = (value: unknown): (number | null)[] => ABILITIES.map((_, i) => num(list(value)[i]));

function entryOf(value: unknown): Entry | null {
  if (!isObj(value)) return null;
  const entry = { name: text(value.name), text: text(value.text) };
  return entry.name || entry.text ? entry : null;
}

function groupOf(value: unknown): Group | null {
  if (!isObj(value) || !GROUP_KINDS.includes(value.kind as GroupKind)) return null;
  const entries = list(value.entries)
    .map(entryOf)
    .filter((e): e is Entry => e !== null);
  if (!entries.length) return null;
  const title = text(value.title);
  const uses = num(value.uses);
  return {
    kind: value.kind as GroupKind,
    ...(title ? { title } : {}),
    ...(uses !== null ? { uses } : {}),
    entries,
  };
}

/** One own monster from a file, or null when it isn't one (no id, no name). */
export function monsterOf(value: unknown): Monster | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  const name = text(value.name).trim();
  if (!id.startsWith('own:') || !name) return null;
  const defences = isObj(value.defences) ? value.defences : {};
  return {
    id,
    source: 'own',
    name,
    kind: text(value.kind),
    cr: text(value.cr),
    ac: num(value.ac),
    hp: num(value.hp),
    hpDice: text(value.hpDice),
    speed: text(value.speed),
    initiative: num(value.initiative),
    scores: six(value.scores),
    saves: six(value.saves),
    defences: Object.fromEntries(
      DEFENCES.filter((key) => text(defences[key])).map((key): [Defence, string] => [key, text(defences[key])]),
    ),
    notes: list(value.notes).map(text).filter(Boolean),
    groups: list(value.groups)
      .map(groupOf)
      .filter((g): g is Group => g !== null),
  };
}

/** An encounter holds at most this many of one monster, like the editor's stepper. */
const MAX_COUNT = 99;

/**
 * The first of each id, the rest dropped. The screens draw these lists keyed by id (and the fight keys its combatants
 * by monster, NPC and player), and Svelte stops the page on a duplicate key: a file written by hand can hold one.
 */
function unique<T>(items: readonly (T | null)[], idOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item): item is T => {
    if (item === null || seen.has(idOf(item))) return false;
    seen.add(idOf(item));
    return true;
  });
}

/** A whole number from 1 to max, or null. */
const whole = (value: unknown, max: number): number | null => {
  const n = num(value);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

function encounterMonsterOf(value: unknown): EncounterMonster | null {
  if (!isObj(value)) return null;
  const monsterId = text(value.monsterId);
  const count = whole(value.count, MAX_COUNT);
  return monsterId && count !== null ? { monsterId, count } : null;
}

function npcOf(value: unknown): Npc | null {
  if (!isObj(value)) return null;
  const npc = { id: text(value.id), monsterId: text(value.monsterId), name: text(value.name).trim() };
  if (!npc.id || !npc.monsterId || !npc.name) return null;
  return { ...npc, role: value.role === 'escorted' ? 'escorted' : 'fights' };
}

function treasureOf(value: unknown): Treasure | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  // Within what the Lager takes, like the editor's fields: the loot pile sends these rows there.
  const name = text(value.name).trim().slice(0, LAGER_LIMITS.itemName);
  const count = whole(value.count, LAGER_LIMITS.count);
  const kind = TREASURE_KINDS.find((k) => k === value.kind);
  if (!id || !name || count === null || !kind) return null;
  return { id, name, kind, count, from: text(value.from) || null };
}

/** One encounter from a file, or null when it isn't one (no id, no name). */
export function encounterIn(value: unknown): Encounter | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  const name = text(value.name).trim();
  if (!id.startsWith('enc:') || !name) return null;
  // Always written as ISO again: the list sorts by comparing these as text.
  const changed = Date.parse(text(value.changed));
  return {
    id,
    name,
    notes: text(value.notes),
    monsters: unique(list(value.monsters).map(encounterMonsterOf), (m) => m.monsterId),
    npcs: unique(list(value.npcs).map(npcOf), (npc) => npc.id),
    treasure: unique(list(value.treasure).map(treasureOf), (t) => t.id),
    changed: new Date(Number.isNaN(changed) ? 0 : changed).toISOString(),
  };
}

/** Reads a file's text: its monsters, encounters and party, or why it can't be loaded. */
export function readFile(source: string): LoadedFile | FileProblem {
  const parsed = ((): unknown => {
    try {
      return JSON.parse(source) as unknown;
    } catch {
      return undefined;
    }
  })();
  if (parsed === undefined) return 'notJson';
  if (!isObj(parsed) || parsed.format !== FILE_FORMAT) return 'notOurs';
  if ((num(parsed.version) ?? 0) > FILE_VERSION) return 'newer';
  const all = Array.isArray(parsed.monsters) ? parsed.monsters : [];
  const readMonsters = all.map(monsterOf);
  const allEncounters = Array.isArray(parsed.encounters) ? parsed.encounters : [];
  const readEncounters = allEncounters.map(encounterIn);
  // Only what couldn't be read counts as skipped; a second copy of an id is dropped without a word.
  const unread = [...readMonsters, ...readEncounters].filter((item) => item === null).length;
  return {
    monsters: unique(readMonsters, (m) => m.id),
    encounters: unique(readEncounters, (e) => e.id),
    // Read like the party field in the encounter editor: names split at commas, trimmed, each once.
    party: Array.isArray(parsed.party) ? partyFrom(list(parsed.party).map(text).join(',')) : null,
    skipped: unread,
  };
}

/** A new own monster's id: "own:" and a random UUID. */
export const newId = (): string => `own:${crypto.randomUUID()}`;
