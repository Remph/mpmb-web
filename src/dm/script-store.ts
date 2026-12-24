// The game master's add-on scripts in the browser's IndexedDB, in a database of their own ("mpmb-web-dm-scripts"), as
// the monsters' pictures are (picture-store.ts): the one with the campaigns and the running fight doesn't change for
// them.
import { committed, done } from '../store/idb.ts';
import { keepFromNowOn } from '../store/keep.ts';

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
  async change(put: readonly DmScript[], gone: readonly string[] = []): Promise<void> {
    const tx = this.db.transaction(SCRIPTS, 'readwrite');
    const store = tx.objectStore(SCRIPTS);
    gone.forEach((id) => store.delete(id));
    put.forEach((script) => store.put(script));
    await committed(tx);
    keepFromNowOn();
  }
}
