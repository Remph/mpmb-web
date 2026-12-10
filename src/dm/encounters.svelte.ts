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

  async load(): Promise<void> {
    await this.run(async (store) => {
      this.list = (await store.encounters()).map(encounterOf);
      const fight = await store.fight();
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
    return this.run((store) => store.putEncounter(changed));
  }

  /** Adds or replaces encounters from a campaign file, keeping when each was last changed. */
  add(...list: Encounter[]): Promise<boolean> {
    const ids = new Set(list.map((e) => e.id));
    this.list = [...list, ...this.list.filter((e) => !ids.has(e.id))].sort((a, b) =>
      b.changed.localeCompare(a.changed),
    );
    this.loads += 1;
    return this.run((store) => store.putEncounter(...list));
  }

  remove(id: string): Promise<boolean> {
    return this.run(async (store) => {
      await store.deleteEncounter(id);
      this.list = (await store.encounters()).map(encounterOf);
    });
  }

  /**
   * The fight after a change. It shows at once and is written behind it: a turn must not wait on the database, and
   * the next change writes the whole fight again anyway.
   */
  setFight(fight: Fight): Promise<boolean> {
    this.fight = fight;
    return this.run((store) => store.putFight($state.snapshot(fight) as Fight));
  }

  endFight(): Promise<boolean> {
    this.fight = null;
    return this.run((store) => store.endFight());
  }
}

export const encounters = new EncountersState();
