// The monsters' pictures as the area's state: by monster, the ones that come with the app too, and the same in every
// encounter and fight. Read when the area opens, kept in step with the database on every change.
import type { Picture } from './pictures.ts';
import { PictureStore } from './picture-store.ts';
import { dmSettings } from './settings.svelte.ts';

class MonsterPictures {
  /** By the monster's id; a monster that isn't here has its usual icon. */
  all: Record<string, Picture> = $state.raw({});
  /** False until the database was read: there may be pictures that don't show. */
  read = $state(false);
  private store: Promise<PictureStore> | null = null;
  /** What was changed here since the last read began: a read that was under way must not undo it. */
  private since: Record<string, Picture | null> = {};

  private open(): Promise<PictureStore> {
    this.store ??= PictureStore.open();
    return this.store;
  }

  private with(pictures: Readonly<Record<string, Picture | null>>, all: Record<string, Picture>): void {
    this.all = Object.fromEntries(
      Object.entries({ ...all, ...pictures }).filter((entry): entry is [string, Picture] => entry[1] !== null),
    );
  }

  /** Reads them; without a database the monsters have their icons. */
  async load(): Promise<void> {
    this.since = {};
    try {
      const read = await (await this.open()).all();
      this.with(this.since, read);
      this.read = true;
    } catch {
      this.store = null;
    }
  }

  of(monsterId: string | null | undefined): Picture | null {
    // Own keys only: an NPC's monster can be called "constructor" in a file written by hand, and every object has one.
    return monsterId && Object.hasOwn(this.all, monsterId) ? (this.all[monsterId] ?? null) : null;
  }

  /** Changes monsters' pictures (null: back to the usual icon); shown at once. True when they are kept. */
  async set(pictures: Readonly<Record<string, Picture | null>>): Promise<boolean> {
    const news = Object.entries(pictures).some(([id, picture]) => this.of(id) !== picture);
    if (news) dmSettings.changedSinceFile(null);
    this.since = { ...this.since, ...pictures };
    this.with(pictures, this.all);
    try {
      await (await this.open()).change(pictures);
      return true;
    } catch {
      this.store = null;
      return false;
    }
  }
}

export const monsterPictures = new MonsterPictures();
