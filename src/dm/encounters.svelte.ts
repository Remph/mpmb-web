// The encounters and the running fight as the area's state, kept in step with the database (store.ts) on every
// change. Like the own monsters (own.svelte.ts): read when the area opens, a failure remembered and shown, the
// database opened afresh on the next try.
import { encounterOf, fightOf, type Encounter, type Fight } from './encounter.ts';
import { DmStore } from './store.ts';

class EncountersState {
  list: Encounter[] = $state([]);
  fight: Fight | null = $state(null);
  /** False until the first read is done, so nothing flashes "no fight running" on a reload. */
  ready = $state(false);
  failed = $state(false);
  /**
   * Counts the campaign files loaded. The open encounter's editor is keyed on it: its fields keep their own copies of
   * the name and notes, which a file replacing that encounter would otherwise leave stale (and the next blur would
   * write them back over the file's).
   */
  loads = $state(0);
  /** Counts the changes made here, for load() (not shown anywhere, so not state). */
  private changes = 0;
  /** Settles when every change's write so far is done, failed or not. */
  private written: Promise<unknown> = Promise.resolve();
  private store: Promise<DmStore> | null = null;

  private open(): Promise<DmStore> {
    this.store ??= DmStore.open();
    return this.store;
  }

  /** Runs a change against the database; false (and remembered) when it fails. */
  private async run(change: (store: DmStore) => Promise<void>): Promise<boolean> {
    try {
      await change(await this.open());
      this.failed = false;
      return true;
    } catch {
      this.store = null;
      this.failed = true;
      return false;
    }
  }

  /** A change: counted, and its write is waited for by a read that runs at the same time (load). */
  private change(write: (store: DmStore) => Promise<void>): Promise<boolean> {
    this.changes += 1;
    const done = this.run(write);
    this.written = Promise.all([this.written, done]);
    return done;
  }

  /**
   * Reads the encounters and the fight; called each time the area opens. A change made meanwhile (a quick "+ New"
   * while the database still opens) must not be undone by it: the read starts only after the writes of the changes so
   * far, and runs again when another change comes during it. Without that the read put back the list from before the
   * new encounter, whose page then said "not found" (the deploy of #133 failed on it, 2026-12-11).
   */
  async load(): Promise<void> {
    await this.run(async (store) => {
      let seen: number;
      let list: Encounter[];
      let fight: Fight | null;
      do {
        seen = this.changes;
        await this.written;
        list = (await store.encounters()).map(encounterOf);
        fight = await store.fight();
      } while (seen !== this.changes);
      this.list = list;
      this.fight = fight && fightOf(fight);
    });
    this.ready = true;
  }

  /**
   * Adds or replaces an encounter; it moves to the top as the newest changed. The list changes at once, before the
   * database: a field left by a tap on "+" saves twice in a row, and the second save must start from the first one's
   * result, not from the encounter as it was (the name or notes typed were lost).
   */
  save(encounter: Encounter): Promise<boolean> {
    // A plain copy: the list's items are the state's proxies, which IndexedDB can't store.
    const changed = { ...($state.snapshot(encounter) as Encounter), changed: new Date().toISOString() };
    this.list = [changed, ...this.list.filter((e) => e.id !== changed.id)];
    return this.change((store) => store.putEncounter(changed));
  }

  /** Adds or replaces encounters from a campaign file, keeping when each was last changed. */
  add(...list: Encounter[]): Promise<boolean> {
    const ids = new Set(list.map((e) => e.id));
    this.list = [...list, ...this.list.filter((e) => !ids.has(e.id))].sort((a, b) =>
      b.changed.localeCompare(a.changed),
    );
    this.loads += 1;
    return this.change((store) => store.putEncounter(...list));
  }

  /**
   * Like save: the list changes at once, then the database. Reading the list back after the delete (as before) could
   * miss an encounter saved during that read and drop it from the list, the same race as load's.
   */
  remove(id: string): Promise<boolean> {
    this.list = this.list.filter((e) => e.id !== id);
    return this.change((store) => store.deleteEncounter(id));
  }

  /**
   * The fight after a change. It shows at once and is written behind it: a turn must not wait on the database, and
   * the next change writes the whole fight again anyway.
   */
  setFight(fight: Fight): Promise<boolean> {
    this.fight = fight;
    return this.change((store) => store.putFight($state.snapshot(fight) as Fight));
  }

  endFight(): Promise<boolean> {
    this.fight = null;
    return this.change((store) => store.endFight());
  }
}

export const encounters = new EncountersState();
