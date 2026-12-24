// The game master's own monsters as the area's state: read once when the area opens, then kept in step with the
// database on every save, delete and load. A failure to open the database (private windows, storage turned off) is
// remembered and shown; the SRD monsters work without it.
import { leave } from '../leave.svelte.ts';
import { sameInFile } from './file.ts';
import { OtherTabs } from './other-tabs.ts';
import { dmSettings } from './settings.svelte.ts';
import { DmStore } from './store.ts';
import type { Monster } from './monster.ts';

class OwnMonstersState {
  list: Monster[] = $state([]);
  /** False until the first read is done, so the list doesn't flash "none of your own" on a reload. */
  ready = $state(false);
  /** The list holds what the database holds. False after a failed read: there may be monsters that don't show. */
  read = $state(false);
  /** The database couldn't be opened or written. */
  failed = $state(false);
  private store: Promise<DmStore> | null = null;
  private readonly otherTabs = new OtherTabs('monsters', () => this.load(true));

  private open(): Promise<DmStore> {
    this.store ??= DmStore.open();
    return this.store;
  }

  /**
   * A database that failed (or that another tab closed for an upgrade, see store.ts) is opened afresh on the next
   * try, instead of every later save failing on the closed one.
   */
  private fail(): void {
    this.store = null;
    this.failed = true;
  }

  /**
   * Reads the list; called when the area opens, and again when another tab changed it (`told`). A monster deleted there
   * stays in this tab's list while something unsaved is open here: it may be that very monster's page, which would go
   * with all that was typed on it.
   */
  async load(told = false): Promise<void> {
    this.otherTabs.listen();
    try {
      const stored = await (await this.open()).list();
      const deleted = told && leave.unsaved ? this.list.filter((m) => !stored.some(({ id }) => id === m.id)) : [];
      this.list = [...stored, ...deleted];
      this.read = true;
      this.failed = false;
    } catch {
      this.fail();
    } finally {
      this.ready = true;
    }
  }

  /** Adds or replaces monsters; true when they are kept. */
  async save(...monsters: Monster[]): Promise<boolean> {
    try {
      const store = await this.open();
      const news = monsters.some((monster) => {
        const old = this.list.find(({ id }) => id === monster.id);
        return !old || !sameInFile.monster(old, monster);
      });
      await store.put(...monsters);
      this.otherTabs.tell();
      this.list = await store.list();
      // Only now: a campaign file saved while this one was written doesn't have it.
      if (news) dmSettings.changedSinceFile(null);
      this.read = true;
      this.failed = false;
      return true;
    } catch {
      this.fail();
      return false;
    }
  }

  async remove(id: string): Promise<boolean> {
    try {
      const store = await this.open();
      await store.delete(id);
      this.otherTabs.tell();
      this.list = await store.list();
      dmSettings.changedSinceFile(null);
      this.read = true;
      this.failed = false;
      return true;
    } catch {
      this.fail();
      return false;
    }
  }
}

export const ownMonsters = new OwnMonstersState();
