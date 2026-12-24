// The monsters' pictures in the browser's IndexedDB, in a database of their own ("mpmb-web-dm-pictures"): beside the
// one with the campaigns and the running fight (store.ts), so that one doesn't change its version for them, and a
// problem with a picture is never a problem with a fight.
import type { Picture } from './pictures.ts';
import { committed, done } from '../store/idb.ts';
import { keepFromNowOn } from '../store/keep.ts';

const DB_NAME = 'mpmb-web-dm-pictures';
const PICTURES = 'pictures';

interface Kept {
  /** The monster's id. */
  id: string;
  picture: Picture;
}

export class PictureStore {
  private constructor(private readonly db: IDBDatabase) {}

  static async open(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<PictureStore> {
    const request = factory.open(name, 1);
    request.addEventListener('upgradeneeded', () => request.result.createObjectStore(PICTURES, { keyPath: 'id' }));
    const db = await done(request);
    db.addEventListener('versionchange', () => db.close());
    return new PictureStore(db);
  }

  /** Every monster's picture, by its id. */
  async all(): Promise<Record<string, Picture>> {
    const store = this.db.transaction(PICTURES, 'readonly').objectStore(PICTURES);
    const kept = await done(store.getAll() as IDBRequest<Kept[]>);
    return Object.fromEntries(kept.map(({ id, picture }) => [id, picture]));
  }

  /** Keeps pictures, all or none; null takes a monster's away. */
  async change(pictures: Readonly<Record<string, Picture | null>>): Promise<void> {
    const tx = this.db.transaction(PICTURES, 'readwrite');
    const store = tx.objectStore(PICTURES);
    Object.entries(pictures).forEach(([id, picture]) => {
      if (picture) store.put({ id, picture } satisfies Kept);
      else store.delete(id);
    });
    await committed(tx);
    keepFromNowOn();
  }
}
