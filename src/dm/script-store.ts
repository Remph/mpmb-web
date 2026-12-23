// The game master's add-on scripts in the browser's IndexedDB, in a database of their own ("mpmb-web-dm-scripts"), as
// the monsters' pictures are (picture-store.ts): the one with the campaigns and the running fight doesn't change for
// them.
const DB_NAME = 'mpmb-web-dm-scripts';
const SCRIPTS = 'scripts';

export interface DmScript {
  id: string;
  /** The script's own name, else its file's. */
  name: string;
  text: string;
  /** When it was added (ISO). */
  added: string;
}

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')));
  });

export class ScriptStore {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<ScriptStore> {
    const request = factory.open(name, 1);
    request.addEventListener('upgradeneeded', () => request.result.createObjectStore(SCRIPTS, { keyPath: 'id' }));
    const db = await done(request);
    db.addEventListener('versionchange', () => db.close());
    return new ScriptStore(db);
  }

  /** Every script, in the order they were added. */
  async all(): Promise<DmScript[]> {
    const store = this.db.transaction(SCRIPTS, 'readonly').objectStore(SCRIPTS);
    const kept = await done(store.getAll() as IDBRequest<DmScript[]>);
    return kept.sort((a, b) => a.added.localeCompare(b.added) || a.name.localeCompare(b.name));
  }

  /** Keeps and removes scripts, all or none. */
  change(put: readonly DmScript[], gone: readonly string[] = []): Promise<void> {
    const tx = this.db.transaction(SCRIPTS, 'readwrite');
    const store = tx.objectStore(SCRIPTS);
    gone.forEach((id) => store.delete(id));
    put.forEach((script) => store.put(script));
    return new Promise((resolve, reject) => {
      const failed = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.addEventListener('complete', () => resolve());
      tx.addEventListener('error', failed);
      tx.addEventListener('abort', failed);
      tx.commit();
    });
  }
}
