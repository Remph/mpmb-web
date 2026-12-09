// The game master's own monsters, in the browser's IndexedDB: a database of its own ("mpmb-web-dm"), apart from the
// characters, so the area never touches a player's sheet (DM view plan, 2026-11-29) and a later campaign file or
// encounters (M19 PR 1.3) can join as stores of their own.
import type { Monster } from './monster.ts';

const DB_NAME = 'mpmb-web-dm';
const DB_VERSION = 1;
const MONSTERS = 'monsters';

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

export class MonsterStore {
  private constructor(private readonly db: IDBDatabase) {}

  /** Opens (and on the first visit creates) the database. `factory` is a stand-in in tests. */
  static async open(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<MonsterStore> {
    const request = factory.open(name, DB_VERSION);
    request.addEventListener('upgradeneeded', () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MONSTERS)) db.createObjectStore(MONSTERS, { keyPath: 'id' });
    });
    const db = await done(request);
    // A newer version in another tab (a deploy came between them): let it upgrade; this tab reloads its list later.
    db.addEventListener('versionchange', () => db.close());
    return new MonsterStore(db);
  }

  /** Every own monster, by name. */
  async list(): Promise<Monster[]> {
    const tx = this.db.transaction(MONSTERS, 'readonly');
    const all = await done(tx.objectStore(MONSTERS).getAll() as IDBRequest<Monster[]>);
    return all.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Adds or replaces monsters, all or none. */
  async put(...monsters: Monster[]): Promise<void> {
    const tx = this.db.transaction(MONSTERS, 'readwrite');
    monsters.forEach((monster) => tx.objectStore(MONSTERS).put(monster));
    await committed(tx);
  }

  async delete(id: string): Promise<void> {
    const tx = this.db.transaction(MONSTERS, 'readwrite');
    tx.objectStore(MONSTERS).delete(id);
    await committed(tx);
  }

  close(): void {
    this.db.close();
  }
}
