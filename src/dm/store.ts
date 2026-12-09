// The game master's data in the browser's IndexedDB: a database of its own ("mpmb-web-dm"), apart from the
// characters, so the area never touches a player's sheet (DM view plan, 2026-11-29). Version 1 held the own
// monsters; version 2 (M19 PR 1.3) adds the encounters and the running fight, each a store of its own.
import type { Encounter, Fight } from './encounter.ts';
import type { Monster } from './monster.ts';

const DB_NAME = 'mpmb-web-dm';
const DB_VERSION = 2;
const MONSTERS = 'monsters';
const ENCOUNTERS = 'encounters';
/** The running fight, at most one; kept so a reload or a closed tab doesn't lose it. */
const FIGHTS = 'fights';
const STORES = [MONSTERS, ENCOUNTERS, FIGHTS] as const;
type StoreName = (typeof STORES)[number];

/** A request as a promise. */
const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')));
  });

/** Resolves when the transaction is written, so a reload right after can't lose it. */
const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('error', () => reject(tx.error ?? new Error('IndexedDB transaction failed')));
    tx.addEventListener('abort', () => reject(tx.error ?? new Error('IndexedDB transaction aborted')));
  });

export class DmStore {
  private constructor(private readonly db: IDBDatabase) {}

  /** Opens (and on the first visit creates) the database. `factory` is a stand-in in tests. */
  static async open(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<DmStore> {
    const request = factory.open(name, DB_VERSION);
    request.addEventListener('upgradeneeded', () => {
      const db = request.result;
      // Each store that is missing, so a version 1 database keeps its monsters and gains the rest.
      STORES.filter((store) => !db.objectStoreNames.contains(store)).forEach((store) =>
        db.createObjectStore(store, { keyPath: 'id' }),
      );
    });
    const db = await done(request);
    // A newer version in another tab (a deploy came between them): let it upgrade; this tab reloads its list later.
    db.addEventListener('versionchange', () => db.close());
    return new DmStore(db);
  }

  private async all<T>(store: StoreName): Promise<T[]> {
    const tx = this.db.transaction(store, 'readonly');
    return done(tx.objectStore(store).getAll() as IDBRequest<T[]>);
  }

  /** Adds or replaces items, all or none. */
  private async putIn(store: StoreName, items: readonly object[]): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    items.forEach((item) => tx.objectStore(store).put(item));
    await committed(tx);
  }

  private async deleteIn(store: StoreName, id: string): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    await committed(tx);
  }

  /** Every own monster, by name. */
  async list(): Promise<Monster[]> {
    return (await this.all<Monster>(MONSTERS)).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Adds or replaces monsters, all or none. */
  put(...monsters: Monster[]): Promise<void> {
    return this.putIn(MONSTERS, monsters);
  }

  delete(id: string): Promise<void> {
    return this.deleteIn(MONSTERS, id);
  }

  /** Every encounter, the newest changed first. */
  async encounters(): Promise<Encounter[]> {
    return (await this.all<Encounter>(ENCOUNTERS)).sort((a, b) => b.changed.localeCompare(a.changed));
  }

  putEncounter(encounter: Encounter): Promise<void> {
    return this.putIn(ENCOUNTERS, [encounter]);
  }

  deleteEncounter(id: string): Promise<void> {
    return this.deleteIn(ENCOUNTERS, id);
  }

  /** The running fight, or null. */
  async fight(): Promise<Fight | null> {
    return (await this.all<Fight>(FIGHTS))[0] ?? null;
  }

  /** Keeps the running fight; a fight started anew replaces the one before. */
  async putFight(fight: Fight): Promise<void> {
    const tx = this.db.transaction(FIGHTS, 'readwrite');
    const store = tx.objectStore(FIGHTS);
    store.clear();
    store.put(fight);
    await committed(tx);
  }

  async endFight(): Promise<void> {
    const tx = this.db.transaction(FIGHTS, 'readwrite');
    tx.objectStore(FIGHTS).clear();
    await committed(tx);
  }

  close(): void {
    this.db.close();
  }
}
