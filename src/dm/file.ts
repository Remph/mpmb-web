// The campaign file: one of the game master's campaigns (name, party, setting) with its encounters (with their NPCs,
// treasure and terrain) and its sessions, and all the own monsters, which every campaign shares. A copy to keep (the browser's
// storage can be cleared) and the way to bring a campaign to another device. JSON with a name and a version: version 1
// held the own monsters only, version 2 the encounters and one party without a campaign, version 3 no sessions,
// version 4 no terrain, version 5 monsters without phases, version 6 no pictures, version 7 typed names only; all still load. A loaded file is read
// field by field: whatever else it holds is dropped, and a monster or encounter that isn't one is counted, not stored.
// The running fight stays out, and so does the loot a fight left: they belong to the device it ran on. In a file kept as a
// copy, loot that found its owner since would come back.
import { isUntouched, partyOf, type DmCampaign, type EncounterParty } from './campaign.ts';
import type { CastMember } from '../sync/api.ts';
import { partyFrom, TREASURE_KINDS } from './encounter.ts';
import type { Encounter, EncounterMonster, Npc, Treasure } from './encounter.ts';
import { LAGER_LIMITS } from '../lager/lager.ts';
import { localDay } from '../local-day.ts';
import { aboutId, MAX_NOTES, type DmSession, type SessionPart } from './session.ts';
import { TERRAIN_LIMITS, TERRAIN_WHEN, type Terrain } from './terrain.ts';
import { ABILITIES, DEFENCES, GROUP_KINDS } from './monster.ts';
import type { Defence, Entry, Group, GroupKind, Monster, MonsterData, Phase } from './monster.ts';
import { MAX_PHASE_HP, MAX_PHASES } from './phases.ts';
import { pictureFrom, type Picture } from './pictures.ts';

const FILE_FORMAT = 'mpmb-web-dm';
const FILE_VERSION = 8;

interface DmFile {
  format: typeof FILE_FORMAT;
  version: number;
  saved: string;
  campaign: DmCampaign;
  monsters: Monster[];
  encounters: Omit<Encounter, 'left'>[];
  sessions: DmSession[];
  /** By the monster's id: of the own monsters and of the SRD's. */
  pictures: Record<string, Picture>;
  /** The names from Sync as last heard, for a device that can't ask the service. */
  characters: CastMember[];
}

export interface LoadedFile {
  /**
   * Null in a file from before version 3, in one whose campaign can't be read, and in one saved only for its monsters:
   * its campaign is the empty one of a first visit, which would only stand beside the campaigns here.
   */
  campaign: DmCampaign | null;
  monsters: Monster[];
  encounters: Encounter[];
  /** The sessions and the page about the campaign; none in a file from before version 4: those here stay. */
  sessions: DmSession[];
  /** A version 2 file's party, or null when the file has none: the names here stay. */
  party: string[] | null;
  /** Monsters' pictures, by the monster's id. */
  pictures: Record<string, Picture>;
  /** The campaign's characters from Sync, as they were when the file was saved. */
  characters: CastMember[];
  /** Monsters, encounters and sessions in the file (or its campaign) that couldn't be read. */
  skipped: number;
  /** Something in it was longer than the app takes, and is cut short. */
  cut: boolean;
  /** When it was saved (ISO), or null when it doesn't say. */
  saved: string | null;
}

/** Why a file can't be loaded at all. */
export type FileProblem = 'notJson' | 'notOurs' | 'newer';

/** Texts in a file are cut at this length, so a broken or hostile file can't fill the browser's storage. */
const MAX_TEXT = 20_000;
const MAX_ITEMS = 200;

/** Whether something was cut since this was last set to false. Reading waits for nothing, so one read at a time. */
let cut = false;

/** The first `max` of a text or a list. */
function upTo<T extends string | unknown[]>(value: T, max: number): T {
  if (value.length > max) cut = true;
  return value.slice(0, max) as T;
}

/**
 * The file's text, ready to download: a campaign with its encounters and sessions, and the own monsters (never the
 * SRD's, they come with the app).
 */
export function fileText(
  campaign: DmCampaign,
  encounters: readonly Encounter[],
  sessions: readonly DmSession[],
  monsters: readonly Monster[],
  pictures: Readonly<Record<string, Picture>> = {},
  characters: readonly CastMember[] = [],
  now = new Date(),
): string {
  const file: DmFile = {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    saved: now.toISOString(),
    campaign,
    monsters: monsters.filter((m) => m.source === 'own'),
    encounters: encounters
      .filter((e) => e.campaignId === campaign.id)
      .map(({ left: _left, ...encounter }) => encounter),
    sessions: sessions.filter((s) => s.campaignId === campaign.id),
    pictures: { ...pictures },
    characters: campaign.sync ? [...characters] : [],
  };
  return JSON.stringify(file, null, 1);
}

/**
 * The words of a name, in any language: runs of letters and digits.
 * Matches "die", "glocke", "2" in "die glocke, 2!"; doesn't match "—" or "…".
 * Try it: https://regex101.com/?flags=gu&regex=%5B%5Cp%7BL%7D%5Cp%7BN%7D%5D%2B&testString=die+glocke%2C+2%21
 */
const WORDS = /[\p{L}\p{N}]+/gu;

/** A campaign's name in a file name is cut at this length. */
const MAX_NAME_PART = 40;

/**
 * "mpmb-web-campaign-the-drowned-bell-2026-12-09.json", by the local date: letters (also umlauts) and digits of the
 * name, so two campaigns saved on one day are told apart.
 */
export function fileName(name: string, now = new Date()): string {
  const words = name.toLowerCase().match(WORDS) ?? [];
  const part = words.join('-').slice(0, MAX_NAME_PART);
  return ['mpmb-web-campaign', ...(part ? [part] : []), `${localDay(now)}.json`].join('-');
}

export type Obj = Record<string, unknown>;
export const isObj = (value: unknown): value is Obj =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const text = (value: unknown): string => (typeof value === 'string' ? upTo(value, MAX_TEXT) : '');
/** Notes, and a stat block's or a terrain effect's words: as long as the app's own boxes let them be. */
const longText = (value: unknown): string => (typeof value === 'string' ? upTo(value, MAX_NOTES) : '');
export const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
export const list = (value: unknown): unknown[] => (Array.isArray(value) ? upTo(value, MAX_ITEMS) : []);
/** Six numbers or nulls, in ABILITIES order. */
const six = (value: unknown): (number | null)[] => ABILITIES.map((_, i) => num(list(value)[i]));

function entryOf(value: unknown): Entry | null {
  if (!isObj(value)) return null;
  const entry = { name: text(value.name), text: longText(value.text) };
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

/** What a stat block in a file says; whatever is missing or no text or number is empty. */
function blockOf(value: Obj): MonsterData {
  const defences = isObj(value.defences) ? value.defences : {};
  return {
    name: text(value.name).trim(),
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
    notes: list(value.notes).map(longText).filter(Boolean),
    groups: list(value.groups)
      .map(groupOf)
      .filter((g): g is Group => g !== null),
  };
}

function phaseOf(value: unknown): Phase | null {
  if (!isObj(value) || !isObj(value.block)) return null;
  const id = text(value.id);
  if (!id) return null;
  const hp = value.hp === 'full' ? 'full' : (whole(value.hp, MAX_PHASE_HP) ?? 'stay');
  return { id, name: text(value.name).trim(), hp, block: blockOf(value.block) };
}

/** One own monster from a file, or null when it isn't one (no id, no name). */
export function monsterOf(value: unknown): Monster | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  const block = blockOf(value);
  if (!id.startsWith('own:') || !block.name) return null;
  const phases = upTo(
    unique(list(value.phases).map(phaseOf), (phase) => phase.id),
    MAX_PHASES,
  );
  return { id, source: 'own', ...block, ...(phases.length ? { phases } : {}) };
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

/** The picture of an NPC or an item, as a field to spread in. */
function pictureIn(value: unknown): { picture?: Picture } {
  const picture = pictureFrom(value);
  return picture ? { picture } : {};
}

/** More monsters with a picture than anyone has; a hostile file must not fill the browser's storage. */
const MAX_PICTURES = 1000;

const picturesOf = (value: unknown): Record<string, Picture> =>
  Object.fromEntries(
    upTo(Object.entries(isObj(value) ? value : {}), MAX_PICTURES).flatMap(([id, kept]) => {
      const picture = id.startsWith('own:') || id.startsWith('srd:') ? pictureFrom(kept) : null;
      return picture ? [[id, picture]] : [];
    }),
  );

function npcOf(value: unknown): Npc | null {
  if (!isObj(value)) return null;
  const npc = { id: text(value.id), monsterId: text(value.monsterId), name: text(value.name).trim() };
  if (!npc.id || !npc.monsterId || !npc.name) return null;
  return { ...npc, role: value.role === 'escorted' ? 'escorted' : 'fights', ...pictureIn(value.picture) };
}

function treasureOf(value: unknown): Treasure | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  // Within what the Lager takes, like the editor's fields: the loot pile sends these rows there.
  const name = upTo(text(value.name).trim(), LAGER_LIMITS.itemName);
  const count = whole(value.count, LAGER_LIMITS.count);
  const kind = TREASURE_KINDS.find((k) => k === value.kind);
  if (!id || !name || count === null || !kind) return null;
  return { id, name, kind, count, from: text(value.from) || null, ...pictureIn(value.picture) };
}

function terrainOf(value: unknown): Terrain | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  const name = text(value.name).trim();
  const at = num(value.at);
  if (!id || !name || at === null || !Number.isInteger(at) || Math.abs(at) > TERRAIN_LIMITS.count) return null;
  return {
    id,
    name,
    at,
    when: TERRAIN_WHEN.find((when) => when === value.when) ?? 'every',
    round: whole(value.round, TERRAIN_LIMITS.round) ?? 1,
    text: longText(value.text),
  };
}

/** Names from a file, read like the ones typed in: split at commas, trimmed, each once. */
const namesOf = (value: unknown): string[] => partyFrom(list(value).map(text).join(','));

/** Names from a file that may hold a comma, as a character's name on a sheet can ("Mira, the Bold"). */
const wholeNames = (value: unknown): string[] => [
  ...new Set(
    list(value)
      .map((v) => text(v).trim())
      .filter(Boolean),
  ),
];

/** The campaign's link to Sync, as fields to spread in. */
function syncIn(value: Obj): Pick<DmCampaign, 'sync' | 'out'> {
  const link = isObj(value.sync) ? value.sync : {};
  const id = whole(link.id, Number.MAX_SAFE_INTEGER);
  if (id === null) return {};
  const out = wholeNames(value.out);
  return { sync: { id, name: text(link.name).trim() }, ...(out.length ? { out } : {}) };
}

export const castFrom = (value: unknown): CastMember[] =>
  list(value).flatMap((member) => {
    if (!isObj(member)) return [];
    const name = text(member.name).trim();
    return name ? [{ name, player: text(member.player).trim() }] : [];
  });

const startOf = (value: unknown): DmCampaign['start'] => (value === 'none' ? 'none' : 'all');

/** A date from a file, always written as ISO again: the lists sort by comparing these as text. */
function dateOf(value: unknown): string {
  const date = Date.parse(text(value));
  return new Date(Number.isNaN(date) ? 0 : date).toISOString();
}

/** The campaign of a version 3 file, or null when it isn't one (no id). */
function campaignOf(value: unknown): DmCampaign | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  if (!id.startsWith('camp:')) return null;
  return {
    id,
    name: text(value.name).trim(),
    party: namesOf(value.party),
    start: startOf(value.start),
    created: dateOf(value.created),
    ...syncIn(value),
  };
}

/** Who is in an encounter; one from an older file has everyone, as it did then. */
const encounterPartyOf = (value: unknown): EncounterParty =>
  isObj(value) ? { start: startOf(value.start), except: wholeNames(value.except) } : partyOf({ start: 'all' });

/** One encounter from a file, or null when it isn't one (no id, no name). */
function encounterIn(value: unknown, campaignId: string): Encounter | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  const name = text(value.name).trim();
  if (!id.startsWith('enc:') || !name) return null;
  return {
    id,
    campaignId,
    party: encounterPartyOf(value.party),
    name,
    notes: longText(value.notes),
    monsters: unique(list(value.monsters).map(encounterMonsterOf), (m) => m.monsterId),
    npcs: unique(list(value.npcs).map(npcOf), (npc) => npc.id),
    treasure: unique(list(value.treasure).map(treasureOf), (t) => t.id),
    terrain: unique(list(value.terrain).map(terrainOf), (t) => t.id),
    left: [],
    changed: dateOf(value.changed),
  };
}

/**
 * A day as the date field writes it, or ''.
 * Matches "2027-01-09"; doesn't match "9.1.2027".
 * Try it: https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2027-01-09
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = (value: unknown): string => {
  const day = text(value);
  return DAY.test(day) && !Number.isNaN(Date.parse(day)) ? day : '';
};

function partIn(value: unknown): SessionPart | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  if (!id) return null;
  return {
    id,
    title: text(value.title).trim(),
    text: longText(value.text),
    encounters: [...new Set(list(value.encounters).map(text).filter(Boolean))],
  };
}

/** One session from a file, or the page about its campaign; null when it is neither. */
function sessionIn(value: unknown, campaignId: string): DmSession | null {
  if (!isObj(value)) return null;
  const id = text(value.id);
  if (!id.startsWith('sess:') && !(campaignId && id === aboutId(campaignId))) return null;
  return {
    id,
    campaignId,
    title: text(value.title).trim(),
    date: dayOf(value.date),
    parts: unique(list(value.parts).map(partIn), (part) => part.id),
    created: dateOf(value.created),
  };
}

/** Reads a file's text: its campaign (or a party), monsters, encounters and sessions, or why it can't be loaded. */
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
  cut = false;
  const readCampaign = campaignOf(parsed.campaign);
  const all = Array.isArray(parsed.monsters) ? parsed.monsters : [];
  const readMonsters = all.map(monsterOf);
  const allEncounters = Array.isArray(parsed.encounters) ? parsed.encounters : [];
  const readEncounters = allEncounters.map((value) => encounterIn(value, readCampaign?.id ?? ''));
  const allSessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
  const readSessions = allSessions.map((value) => sessionIn(value, readCampaign?.id ?? ''));
  // Only what couldn't be read counts as skipped; a second copy of an id is dropped without a word.
  const broken = parsed.campaign !== undefined && !readCampaign ? [null] : [];
  const unread = [...readMonsters, ...readEncounters, ...readSessions, ...broken].filter(
    (item) => item === null,
  ).length;
  const encounters = unique(readEncounters, (e) => e.id);
  const sessions = unique(readSessions, (s) => s.id);
  const file = {
    campaign: readCampaign && !isUntouched(readCampaign, encounters, sessions) ? readCampaign : null,
    monsters: unique(readMonsters, (m) => m.id),
    encounters,
    sessions,
    party: Array.isArray(parsed.party) ? namesOf(parsed.party) : null,
    pictures: picturesOf(parsed.pictures),
    characters: readCampaign?.sync ? castFrom(parsed.characters) : [],
    skipped: unread,
    saved: Number.isNaN(Date.parse(text(parsed.saved))) ? null : dateOf(parsed.saved),
  };
  // After all of it was read.
  return { ...file, cut };
}

/** An item as a file gives it back, to compare; what a file would cut short is never the same as what it gives back. */
function content(read: () => object | null): string {
  cut = false;
  const item = read();
  return JSON.stringify([item, cut]);
}
const same =
  <T>(read: (item: T) => object | null) =>
  (a: T, b: T): boolean =>
    content(() => read(a)) === content(() => read(b));

/**
 * Whether two things say the same, as far as a campaign file holds them: when an encounter was last changed doesn't
 * count, and neither does the order in which an older version of the app stored the fields.
 */
export const sameInFile = {
  campaign: same<DmCampaign>(campaignOf),
  encounter: same<Encounter>((one) => encounterIn({ ...one, changed: '' }, one.campaignId)),
  session: same<DmSession>((one) => sessionIn(one, one.campaignId)),
  monster: same<Monster>(monsterOf),
};

/** A new own monster's id: "own:" and a random UUID. */
export const newId = (): string => `own:${crypto.randomUUID()}`;
export const newPhaseId = (): string => `phase:${crypto.randomUUID()}`;
