// The game master's add-on scripts and the magic items and spells they bring, as the area's state. The scripts are read
// from the database when the area opens. The lists come from MPMB's engine, which runs only for that: started when
// something asks for one, it reads both once and ends, so no engine stays beside a fight.
import { sameScript, scriptName } from '../build/add-ons.ts';
import type { ListedMagicItem, MagicItemDetail } from '../engine/magic-item-text.ts';
import type { OtherScript } from '../session/types.ts';
import { EngineClient } from '../worker/client.ts';
import { newEngineWorker } from '../worker/start.ts';
import type { ListedSpell } from '../engine/spell-text.ts';
import { findItem, readItems } from './items.ts';
import { ScriptStore, type DmScript } from './script-store.ts';
import { spellFinder } from './spells.ts';

/** The engine's answer, not checked yet (items.ts readItems). */
type ReadItems = (scripts: readonly DmScript[]) => Promise<unknown>;

/** The scripts ask the page nothing (engine/script-items.ts), so nothing here answers. */
const readInWorker: ReadItems = (scripts) =>
  new EngineClient(
    {
      alert: () => Promise.reject(),
      dialog: () => Promise.reject(),
      menu: () => Promise.reject(),
      openFile: () => Promise.reject(),
    },
    newEngineWorker,
  ).scriptItems(scripts.map(({ id, text }) => ({ key: id, text })));

/** How long a hand-out waits for the list (ms). */
const PATIENCE = 5000;

export class DmItems {
  scripts: DmScript[] = $state.raw([]);
  /** Null until they are read for the scripts there are now. */
  items: ListedMagicItem[] | null = $state.raw(null);
  /**
   * Empty until they are read. While a changed set of scripts is read the old ones stay: the names in an open stat
   * block would stop being buttons under the finger.
   */
  private spells: ListedSpell[] = $state.raw([]);
  /** Finds the names of spells in an ability's text. */
  readonly spellsIn = $derived(spellFinder(this.spells));
  /** The scripts (by id) that don't run. */
  broken: string[] = $state.raw([]);
  /** The engine is reading them. */
  reading = $state(false);
  /** The engine couldn't read them. */
  failed = $state(false);
  /** The scripts in this browser's characters, to take over here (set by the app). */
  elsewhere: () => Promise<OtherScript[]> = () => Promise.resolve([]);
  private store: Promise<ScriptStore> | null = null;
  /** The scripts from the database: a list asked for right after the area opened waits for them. */
  private loaded: Promise<void> | null = null;
  /** The read under way; counted, because a script added meanwhile asks for another one. */
  private running: Promise<void> | null = null;
  private reads = 0;
  /** Counts the changes: what the database said before one is out of date. */
  private changes = 0;

  constructor(
    private readonly read: ReadItems = readInWorker,
    private readonly openStore: () => Promise<ScriptStore> = () => ScriptStore.open(),
  ) {}

  private open(): Promise<ScriptStore> {
    this.store ??= this.openStore();
    return this.store;
  }

  /** Reads the scripts; without a database there are none, and MPMB's own items still work. */
  load(): Promise<void> {
    this.loaded = (async () => {
      const before = this.changes;
      try {
        const scripts = await (await this.open()).all();
        if (before !== this.changes) return;
        if (scripts.map((s) => s.id).join() === this.scripts.map((s) => s.id).join()) return;
        this.scripts = scripts;
        this.forget();
      } catch {
        this.store = null;
      }
    })();
    return this.loaded;
  }

  private forget(): void {
    this.reads += 1;
    this.items = null;
    this.running = null;
    this.reading = false;
    this.failed = false;
  }

  /** Makes sure the items are read, or being read. */
  async need(): Promise<void> {
    await this.loaded;
    if (this.items) return;
    // Again when a script was added or removed meanwhile; not when the read failed.
    do {
      this.running ??= this.readNow();
      await this.running;
    } while (!this.items && !this.failed);
  }

  /** As `need`, but no longer than `limit` ms: a hand-out doesn't wait for a script that hangs. */
  async soon(limit = PATIENCE): Promise<void> {
    if (this.items) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.need(), new Promise((resolve) => (timer = setTimeout(resolve, limit)))]);
    clearTimeout(timer);
  }

  private async readNow(): Promise<void> {
    const mine = (this.reads += 1);
    this.reading = true;
    this.failed = false;
    try {
      const { items, spells, broken } = readItems(await this.read(this.scripts));
      if (mine !== this.reads) return;
      this.items = items;
      this.spells = spells;
      this.broken = broken;
    } catch {
      if (mine === this.reads) this.failed = true;
    } finally {
      if (mine === this.reads) {
        this.reading = false;
        this.running = null;
      }
    }
  }

  find(name: string): MagicItemDetail | null {
    return this.items && findItem(this.items, name);
  }

  /**
   * Adds scripts, each in place of an older version of it (the same iFileName), of two versions added at once the last;
   * true when they are kept.
   */
  async add(files: readonly { name: string; text: string }[]): Promise<boolean> {
    const added = new Date().toISOString();
    const same = (a: string, b: string) => a === b || sameScript(a, b);
    const fresh = files
      .filter(({ text }, i) => !files.slice(i + 1).some((later) => same(later.text, text)))
      .map(({ name, text }): DmScript => ({ id: crypto.randomUUID(), name: scriptName(text) ?? name, text, added }));
    const old = this.scripts.filter((script) => fresh.some((one) => same(one.text, script.text)));
    return this.change(
      [...this.scripts.filter((script) => !old.includes(script)), ...fresh],
      fresh,
      old.map(({ id }) => id),
    );
  }

  remove(id: string): Promise<boolean> {
    return this.change(
      this.scripts.filter((script) => script.id !== id),
      [],
      [id],
    );
  }

  private async change(scripts: DmScript[], put: readonly DmScript[], gone: readonly string[]): Promise<boolean> {
    this.changes += 1;
    this.scripts = scripts;
    this.forget();
    void this.need();
    try {
      await (await this.open()).change(put, gone);
      return true;
    } catch {
      this.store = null;
      return false;
    }
  }
}

export const dmItems = new DmItems();
