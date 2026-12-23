// The characters on this device, in the browser's IndexedDB: they survive a reload and stay until the
// player deletes them (or clears the site's data, which is what backups are for).
//
// Two object stores: `meta` holds what the character list shows (a few hundred bytes each), `data` the
// sheet itself (half a megabyte or more). The list reads only `meta`.
import type { AddOns } from '../engine/add-ons.ts';
import type { SheetChange } from '../engine/sheet-changes.ts';
import type { CharacterData } from '../engine/sheet-data.ts';
import type { UltCharges } from '../homebrew/ult.ts';
import type { SetupChoice } from '../play/attack-setup.ts';
import { readHidden } from '../play/action-edit.ts';
import type { HiddenAction } from '../play/action-edit.ts';
import { readWeaponMarks } from '../play/edge.ts';
import type { DoubleMarks, WeaponMarks } from '../play/edge.ts';
import type { Effect } from '../play/effects.ts';
import { readFace, type Face } from '../play/pictures.ts';
import type { InForm } from '../play/wild-shapes.ts';
import { sheetColor, type SheetColor } from '../look.ts';
import { textOf } from './field-text.ts';
import { pointNeeded, surplus } from './restore-points.ts';
import type { PointReason, RestorePoint } from './restore-points.ts';
import type { SyncRecord } from '../sync/plan.ts';

export interface CharacterMeta {
  id: string;
  /** From the sheet: name, class and levels, species; empty when the player left them empty. */
  name: string;
  classes: string;
  species: string;
  addOns: AddOns;
  /** The sheet's colour ("Color.Theme", Colorful sheet) when it isn't MPMB's default purple; see src/look.ts. */
  color?: SheetColor;
  /** The portrait's small picture for the list (a data URL), when the character has a portrait. */
  portrait?: string;
  /** ISO dates. `updated` is the last change on any device (a backup carries it along). */
  created: string;
  updated: string;
  /** ISO date of the last backup made in this browser (or the backup it was restored from); see backup-reminder.ts. */
  lastBackup?: string;
  /** The last update of the character to a new release of MPMB's sheet, when it had one. */
  sheetUpdate?: SheetUpdate;
  /** Homebrew the app adds on top of MPMB's sheet (never in a PDF); see src/homebrew/. */
  homebrew?: CharacterHomebrew;
  /**
   * The campaign the character plays in (its id at the sync service), 'none' for none; unset, the player's first
   * campaign. It picks the Lager the character's Inventory shows.
   */
  campaign?: number | 'none';
}

/**
 * A character's values that live only in the app, never in a PDF: homebrew (kept even while its switch is
 * off, so turning it on again finds them) and the play view's own marks.
 */
export interface CharacterHomebrew {
  ult?: UltCharges;
  /** Features the player switches on and off (src/play/effects.ts). */
  effects?: Effect[];
  /** Whether attack rolls against the character have advantage or disadvantage (the sheet has no box for it). */
  acEdge?: 'adv' | 'dis';
  /** Attack rows' proficiency and ability as the player set them by hand (src/play/attack-setup.ts). */
  attackChoices?: SetupChoice[];
  /** The Wild Shape form the character is in (src/play/wild-shapes.ts); the sheet has no box for it. */
  wildShape?: InForm;
  /** Rolls marked with double advantage or disadvantage, the house rule (src/play/edge.ts). */
  doubleEdges?: DoubleMarks;
  /** Attack marks for one weapon only, by the weapon's name (src/play/edge.ts). */
  weaponEdges?: WeaponMarks;
  /** Action rows MPMB filled that the player hid from the Actions card (src/play/action-edit.ts). */
  hiddenActions?: HiddenAction[];
  /** Where the face is in the portrait, when the player picked the spot (src/play/pictures.ts). */
  face?: Face;
}

/** A character moved to a new release of MPMB's sheet with MPMB's own import. */
export interface SheetUpdate {
  /** MPMB's version numbers, as the sheets' document info has them ("24.2.0"). */
  from: string;
  to: string;
  /** ISO date. */
  date: string;
  /** Whether the player has seen the note about it (kept the update, or undid it). */
  seen: boolean;
  /** How many entries the player sees differ from before (the update note says so). */
  changes: number;
  /** The player went back to the version before: the character stays on `from` until they update again. */
  undone?: boolean;
  /**
   * The character's entries moved over as they were, because the new sheet has the same form (carry-over.ts);
   * without it, MPMB's import moved it.
   */
  carried?: boolean;
  /**
   * After an undo, the player closed the line that offers the update again ("Not now"): the Sheet menu keeps
   * the offer as a tile instead.
   */
  parked?: boolean;
}

export interface StoredCharacter {
  meta: CharacterMeta;
  data: CharacterData;
}

/** The character as it was before its last sheet update, kept so that the player can go back. */
export interface PreviousVersion extends StoredCharacter {
  /** MPMB's closing "Things to consider about the import" text (English, as MPMB writes it). */
  summary: string;
  /** The entries the player sees that differ after the update. */
  changes: SheetChange[];
}

const DB_NAME = 'mpmb-web';
/** 2: the `previous` store (sheet updates). 3: the `points` store (restore points). 4: the `sync` store. */
const DB_VERSION = 4;
const META = 'meta';
const DATA = 'data';
/** The copy each character had before its last sheet update, by id (see PreviousVersion). */
const PREVIOUS = 'previous';
/**
 * Each character's restore points (restore-points.ts), keyed [character id, ISO date], with an index by
 * character: the index lists one character's points in the order they were taken.
 */
const POINTS = 'points';
const BY_CHARACTER = 'character';
/** What this browser knows of each character at the sync service (src/sync/plan.ts), by id. */
const SYNC = 'sync';

/** A request as a promise. */
const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')));
  });

/**
 * Resolves when the transaction is written, so a reload right after can't lose it. Called once everything is asked for:
 * the commit goes out at once. Left to itself, the browser commits only after the page has heard that the last request
 * is done, and a page that is slow and reloaded in between never hears it: the change is dropped without a word.
 */
const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('error', () => reject(tx.error ?? new Error('IndexedDB transaction failed')));
    tx.addEventListener('abort', () => reject(tx.error ?? new Error('IndexedDB transaction aborted')));
    tx.commit();
  });

/**
 * Another tab and this one disagree on the database's version (a deploy came between them). Without
 * these, the newer tab's opening waited without end while the older tab kept the database open, and the
 * start page stayed empty without a word.
 */
export interface VersionEvents {
  /** This tab wants a newer version, and an older tab still has the database open. */
  blocked?: () => void;
  /**
   * A newer tab wants to upgrade: this tab has closed the database so the upgrade can go on, and can't
   * save any more until it is reloaded.
   */
  replaced?: () => void;
}

/** One character's restore points, the oldest first (the index sorts by its primary key, [id, date]). */
const pointsIn = (points: IDBObjectStore, id: string): Promise<RestorePoint[]> =>
  done(points.index(BY_CHARACTER).getAll(id) as IDBRequest<RestorePoint[]>);

export class CharacterStore {
  private constructor(private readonly db: IDBDatabase) {}

  /** Opens (and on the first visit creates) the database. `factory` is a stand-in in tests. */
  static async open(
    factory: IDBFactory = indexedDB,
    name = DB_NAME,
    events: VersionEvents = {},
    version = DB_VERSION,
  ): Promise<CharacterStore> {
    const request = factory.open(name, version);
    request.addEventListener('upgradeneeded', () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(DATA)) db.createObjectStore(DATA);
      if (!db.objectStoreNames.contains(PREVIOUS)) db.createObjectStore(PREVIOUS);
      if (!db.objectStoreNames.contains(POINTS)) db.createObjectStore(POINTS).createIndex(BY_CHARACTER, 'meta.id');
      if (!db.objectStoreNames.contains(SYNC)) db.createObjectStore(SYNC);
    });
    // The opening goes on by itself once the other tab closes its database (or is closed).
    request.addEventListener('blocked', () => events.blocked?.());
    const db = await done(request);
    db.addEventListener('versionchange', () => {
      db.close();
      events.replaced?.();
    });
    return new CharacterStore(db);
  }

  /** Every character's list entry, the last changed first. */
  async list(): Promise<CharacterMeta[]> {
    const tx = this.db.transaction(META, 'readonly');
    const all = await done(tx.objectStore(META).getAll() as IDBRequest<CharacterMeta[]>);
    return all.sort((a, b) => b.updated.localeCompare(a.updated));
  }

  async get(id: string): Promise<StoredCharacter | undefined> {
    const tx = this.db.transaction([META, DATA], 'readonly');
    const [meta, data] = await Promise.all([
      done(tx.objectStore(META).get(id) as IDBRequest<CharacterMeta | undefined>),
      done(tx.objectStore(DATA).get(id) as IDBRequest<CharacterData | undefined>),
    ]);
    return meta && data ? { meta, data } : undefined;
  }

  /** Adds or replaces characters, all or none. */
  async put(...characters: StoredCharacter[]): Promise<void> {
    const tx = this.db.transaction([META, DATA], 'readwrite');
    characters.forEach(({ meta, data }) => {
      tx.objectStore(META).put(meta);
      tx.objectStore(DATA).put(data, meta.id);
    });
    await committed(tx);
  }

  /**
   * Deletes a character with everything kept of it. `tombstone`: its sync record stays, marked deleted, until the
   * sync service has heard of the delete (written in the same transaction, so the delete can't get lost).
   */
  async delete(id: string, tombstone?: SyncRecord): Promise<void> {
    const tx = this.db.transaction([META, DATA, PREVIOUS, POINTS, SYNC], 'readwrite');
    if (tombstone) tx.objectStore(SYNC).put({ ...tombstone, deleted: true }, id);
    else tx.objectStore(SYNC).delete(id);
    tx.objectStore(META).delete(id);
    tx.objectStore(DATA).delete(id);
    tx.objectStore(PREVIOUS).delete(id);
    const points = tx.objectStore(POINTS);
    const keys = await done(points.index(BY_CHARACTER).getAllKeys(id));
    keys.forEach((key) => points.delete(key));
    await committed(tx);
  }

  /** A character's restore points, the newest first. */
  async points(id: string): Promise<RestorePoint[]> {
    const tx = this.db.transaction(POINTS, 'readonly');
    return (await pointsIn(tx.objectStore(POINTS), id)).reverse();
  }

  /**
   * Keeps the character as it is as a restore point, unless it hasn't changed since the newest one; the
   * oldest beyond KEEP_POINTS go. True when a point was taken.
   */
  async addPoint(character: StoredCharacter, reason: PointReason, now = new Date()): Promise<boolean> {
    const tx = this.db.transaction(POINTS, 'readwrite');
    const points = tx.objectStore(POINTS);
    const before = await pointsIn(points, character.meta.id);
    if (!pointNeeded(character.meta, before.at(-1))) {
      await committed(tx);
      return false;
    }
    const point: RestorePoint = { ...character, at: now.toISOString(), reason };
    points.put(point, [character.meta.id, point.at]);
    surplus([...before, point]).forEach((old) => points.delete([old.meta.id, old.at]));
    await committed(tx);
    return true;
  }

  /**
   * Rolls a character back to one of its points, all or none: the character as it is now becomes a point
   * ("before rolling back", so the rollback can be undone), and the point rolled back to goes, since the
   * character is now that. Returns the character's new list entry.
   */
  async rollBack(current: StoredCharacter, point: RestorePoint, now = new Date()): Promise<CharacterMeta> {
    const id = current.meta.id;
    // A change like any other: the list moves it up, and the backup reminder counts it.
    const meta: CharacterMeta = {
      ...point.meta,
      id,
      created: current.meta.created,
      updated: now.toISOString(),
      ...(current.meta.lastBackup ? { lastBackup: current.meta.lastBackup } : {}),
    };
    const tx = this.db.transaction([META, DATA, POINTS], 'readwrite');
    const points = tx.objectStore(POINTS);
    const before = await pointsIn(points, id);
    const kept = before.filter((p) => p.at !== point.at);
    const saved: RestorePoint = { ...current, at: now.toISOString(), reason: 'rollback' };
    points.delete([id, point.at]);
    points.put(saved, [id, saved.at]);
    surplus([...kept, saved]).forEach((old) => points.delete([id, old.at]));
    tx.objectStore(META).put(meta);
    tx.objectStore(DATA).put(point.data, id);
    await committed(tx);
    return meta;
  }

  /**
   * Saves a character updated to a new sheet together with its copy from before, all or none: an update
   * is never saved without the way back. Replaces the copy of an earlier update.
   */
  async putUpdated(character: StoredCharacter, previous: PreviousVersion): Promise<void> {
    const tx = this.db.transaction([META, DATA, PREVIOUS], 'readwrite');
    tx.objectStore(META).put(character.meta);
    tx.objectStore(DATA).put(character.data, character.meta.id);
    tx.objectStore(PREVIOUS).put(previous, character.meta.id);
    await committed(tx);
  }

  /** Drops the copy from before the last sheet update: the player went back to it, and it is open again. */
  async dropPrevious(id: string): Promise<void> {
    const tx = this.db.transaction(PREVIOUS, 'readwrite');
    tx.objectStore(PREVIOUS).delete(id);
    await committed(tx);
  }

  /** Every sync record (src/sync/plan.ts), by character id. */
  async syncRecords(): Promise<Map<string, SyncRecord>> {
    const tx = this.db.transaction(SYNC, 'readonly');
    const store = tx.objectStore(SYNC);
    const [keys, values] = await Promise.all([
      done(store.getAllKeys()),
      done(store.getAll() as IDBRequest<SyncRecord[]>),
    ]);
    return new Map(keys.map((key, i) => [String(key), values[i] as SyncRecord]));
  }

  /**
   * Notes what the service has of a character (null forgets it). Its `pushed` is the `updated` that was sent, so a
   * save made while it was on its way has another `updated` and stays a change to send.
   */
  async setSync(id: string, record: SyncRecord | null): Promise<void> {
    const tx = this.db.transaction(SYNC, 'readwrite');
    if (record) tx.objectStore(SYNC).put(record, id);
    else tx.objectStore(SYNC).delete(id);
    await committed(tx);
  }

  /**
   * Changes a sync record from what it is right now, read and written in one go: the player may have deleted the
   * character while the service was answering, and that note must not be written over. `change` gets undefined
   * without a record; null forgets it.
   */
  async changeSync(id: string, change: (now: SyncRecord | undefined) => SyncRecord | null): Promise<void> {
    const tx = this.db.transaction(SYNC, 'readwrite');
    const store = tx.objectStore(SYNC);
    const record = change(await done(store.get(id) as IDBRequest<SyncRecord | undefined>));
    if (record) store.put(record, id);
    else store.delete(id);
    await committed(tx);
  }

  /**
   * A character from the sync service, all or none: the copy and its record together. `point`: this browser's
   * copy first becomes a restore point (it lost a clash), even when its `updated` matches
   * the newest point's, since what it lost against is newer.
   */
  async putSynced(
    character: StoredCharacter,
    record: SyncRecord,
    point?: PointReason,
    now = new Date(),
  ): Promise<void> {
    const id = character.meta.id;
    const tx = this.db.transaction([META, DATA, POINTS, SYNC], 'readwrite');
    if (point) {
      const meta = await done(tx.objectStore(META).get(id) as IDBRequest<CharacterMeta | undefined>);
      const data = await done(tx.objectStore(DATA).get(id) as IDBRequest<CharacterData | undefined>);
      if (meta && data) {
        const points = tx.objectStore(POINTS);
        const before = await pointsIn(points, id);
        const kept: RestorePoint = { meta, data, at: now.toISOString(), reason: point };
        points.put(kept, [id, kept.at]);
        surplus([...before, kept]).forEach((old) => points.delete([id, old.at]));
      }
    }
    tx.objectStore(META).put(character.meta);
    tx.objectStore(DATA).put(character.data, id);
    tx.objectStore(SYNC).put(record, id);
    await committed(tx);
  }

  /** Replaces only the list entry (the update note was seen), keeping the sheet. */
  async putMeta(meta: CharacterMeta): Promise<void> {
    const tx = this.db.transaction(META, 'readwrite');
    tx.objectStore(META).put(meta);
    await committed(tx);
  }

  /** The character's copy from before its last sheet update, if it has one. */
  async previous(id: string): Promise<PreviousVersion | undefined> {
    const tx = this.db.transaction(PREVIOUS, 'readonly');
    return done(tx.objectStore(PREVIOUS).get(id) as IDBRequest<PreviousVersion | undefined>);
  }

  close(): void {
    this.db.close();
  }
}

/** Any digit: a class text with a level in it ("Paladin 8"). */
const HAS_LEVEL = /\d/;

/**
 * The class line of the list and the top bar. A player may type only a subclass ("Evoker"), which MPMB
 * understands; the line then gets the character's level, as MPMB writes classes: "Evoker 10".
 */
function classLine(data: CharacterData): string {
  const classes = textOf(data, 'Class and Levels');
  const level = textOf(data, 'Character Level');
  return classes && level && !HAS_LEVEL.test(classes) ? `${classes} ${level}` : classes;
}

/**
 * The list entry for a character, from its sheet. `before` keeps the id, creation date, the app's own values
 * (sheet update, homebrew, campaign) and the last backup.
 */
export function describeCharacter(
  data: CharacterData,
  addOns: AddOns,
  before: Pick<CharacterMeta, 'id' | 'created' | 'sheetUpdate' | 'homebrew' | 'campaign' | 'lastBackup'> | null,
  now = new Date(),
): CharacterMeta {
  const portrait = data.images?.portrait?.thumb;
  const color = sheetColor(data.fields['Color.Theme']?.value);
  const sheetUpdate = before?.sheetUpdate;
  const homebrew = before?.homebrew;
  const lastBackup = before?.lastBackup;
  // The campaign is the player's choice in the Sheet menu, not on the sheet: every save rewrites the meta from the
  // sheet, so without this the next change put the character back into the first campaign's Lager.
  const campaign = before?.campaign;
  return {
    ...(portrait ? { portrait } : {}),
    ...(color ? { color } : {}),
    ...(sheetUpdate ? { sheetUpdate: { ...sheetUpdate } } : {}),
    // A copy, for the same reason as the add-ons below.
    ...(homebrew ? { homebrew: copyHomebrew(homebrew) } : {}),
    ...(campaign !== undefined ? { campaign } : {}),
    ...(lastBackup ? { lastBackup } : {}),
    id: before?.id ?? crypto.randomUUID(),
    name: textOf(data, 'PC Name'),
    classes: classLine(data),
    species: textOf(data, 'Race'),
    // A copy: the page's add-ons can be reactive proxies, which IndexedDB can't store.
    addOns: { files: [...addOns.files], manual: addOns.manual },
    created: before?.created ?? now.toISOString(),
    updated: now.toISOString(),
  };
}

/** A plain copy (the page's values can be reactive proxies, which IndexedDB can't store). */
export function copyHomebrew(homebrew: CharacterHomebrew): CharacterHomebrew {
  const { ult, effects, acEdge, attackChoices, wildShape, doubleEdges, weaponEdges, hiddenActions } = homebrew;
  const face = readFace(homebrew.face);
  return {
    ...(ult ? { ult: { ...ult } } : {}),
    ...(effects ? { effects: effects.map(copyEffect) } : {}),
    ...(acEdge ? { acEdge } : {}),
    ...(attackChoices ? { attackChoices: attackChoices.map((c) => ({ ...c })) } : {}),
    ...(wildShape ? { wildShape: { ...wildShape } } : {}),
    ...(doubleEdges ? { doubleEdges: { ...doubleEdges } } : {}),
    ...(weaponEdges ? { weaponEdges: readWeaponMarks(weaponEdges) } : {}),
    ...(hiddenActions ? { hiddenActions: readHidden(hiddenActions) } : {}),
    ...(face ? { face } : {}),
  };
}

function copyEffect(effect: Effect): Effect {
  const applied = effect.applied;
  if (!applied) return { ...effect, applied: null };
  const { ac, bonuses, speed, skill, against, attackEdge } = applied;
  return {
    ...effect,
    applied: {
      ...(ac ? { ac: { ...ac } } : {}),
      attacks: applied.attacks.map((a) => ({ ...a })),
      ...(bonuses ? { bonuses: bonuses.map((b) => ({ ...b })) } : {}),
      ...(speed ? { speed: { ...speed } } : {}),
      ...(skill ? { skill: { ...skill } } : {}),
      ...(against ? { against: { ...against } } : {}),
      ...(attackEdge ? { attackEdge: { ...attackEdge } } : {}),
    },
  };
}

/**
 * Asks the browser to keep the site's data even when the disk runs low; otherwise it may clear it
 * without asking. Firefox asks the player once; others decide by themselves. False when refused or
 * unknown, then backups matter even more.
 */
export async function keepStorage(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
