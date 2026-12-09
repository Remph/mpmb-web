// The game master's own monsters as a file: a copy to keep (the browser's storage can be cleared) and the way to
// bring them to another device. JSON with a name and a version, so the campaign file of M19 PR 1.5 can grow out of
// it and an old file still loads. A loaded file is read field by field: whatever else it holds is dropped, and a
// monster that isn't one is counted, not stored.
import { ABILITIES, DEFENCES, GROUP_KINDS } from './monster.ts';
import type { Defence, Entry, Group, GroupKind, Monster } from './monster.ts';

export const FILE_FORMAT = 'mpmb-web-dm';
export const FILE_VERSION = 1;

export interface DmFile {
  format: typeof FILE_FORMAT;
  version: number;
  saved: string;
  monsters: Monster[];
}

export interface LoadedFile {
  monsters: Monster[];
  /** Monsters in the file that couldn't be read. */
  skipped: number;
}

/** Why a file can't be loaded at all. */
export type FileProblem = 'notJson' | 'notOurs' | 'newer';

/** Texts in a file are cut at this length, so a broken or hostile file can't fill the browser's storage. */
const MAX_TEXT = 20_000;
const MAX_ITEMS = 200;
/** Month and day in a file name: "07". */
const DATE_DIGITS = 2;

/** The file's text, ready to download: the own monsters only. */
export function fileText(monsters: Monster[], now = new Date()): string {
  const file: DmFile = {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    saved: now.toISOString(),
    monsters: monsters.filter((m) => m.source === 'own'),
  };
  return JSON.stringify(file, null, 1);
}

/** "mpmb-web-monsters-2026-12-09.json", by the local date. */
export function fileName(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(DATE_DIGITS, '0');
  return `mpmb-web-monsters-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, MAX_TEXT) : '');
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, MAX_ITEMS) : []);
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

/** Reads a file's text: its monsters, or why it can't be loaded. */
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
  const monsters = all.map(monsterOf).filter((m): m is Monster => m !== null);
  return { monsters, skipped: all.length - monsters.length };
}

/** A new own monster's id: "own:" and a random UUID. */
export const newId = (): string => `own:${crypto.randomUUID()}`;
