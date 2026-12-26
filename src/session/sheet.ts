// Work on the open sheet: the views' changes in line, MPMB's menus, what the Build screen reads and picks, and the
// save that follows.
import type { ScriptChanges, ScriptFiles } from '../engine/add-ons.ts';
import { parseScriptFiles, scriptName } from '../build/add-ons.ts';
import type { BuilderInfo, UnitSystem } from '../engine/builder.ts';
import type { ScoreChange } from '../engine/scores.ts';
import type { SpellPicks, SpellSheetPicks, SpellsInfo } from '../engine/spells.ts';
import type { CompanionTemplate } from '../engine/companion-options.ts';
import type { ImageSlot, SheetImage } from '../engine/types.ts';
import { fitPicture } from '../play/pictures.ts';
import { followMaxHp } from '../play/rules.ts';
import { isShown, readAttacks } from '../play/read.ts';
import { keptWeaponMarks, readWeaponMarks } from '../play/edge.ts';
import { keepChoices, readChoices } from '../play/attack-setup.ts';
import { copyHomebrew, describeCharacter } from '../store/characters.ts';
import type { Beast } from '../play/wild-shapes.ts';
import type { MagicItemDetail, SimilarMagicItem } from '../engine/magic-item-text.ts';
import type { FieldViews } from '../worker/views.ts';
import type { Back } from '../popups/back.ts';
import type { OtherScript, OpenCharacter, Step, StepsFrom } from './types.ts';
import { readOnly, expected, fieldOf } from './types.ts';
import { settled } from './core.svelte.ts';
import { SessionOpen } from './open.ts';

/** Where MPMB keeps the imported script files in a saved sheet (Acrobat's toSource of CurrentScriptFiles). */
const SCRIPT_FILES_FIELD = 'User_Imported_Files.Stringified';

/** The name of MPMB's bookmark that empties the sheet. */
const RESET = 'Reset';

/** Whether any field differs; the client replaces a changed field's view, so a changed one is a new object. */
function fieldsChanged(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>): boolean {
  const names = Object.keys(after);
  return names.length !== Object.keys(before).length || names.some((name) => before[name] !== after[name]);
}

export abstract class SessionSheet extends SessionOpen {
  private nextChange = 1;
  /**
   * Changes and Build steps waiting in line, the one running included. The last one saves for all of them:
   * a save writes the whole character (about 600 KB), and five quick taps would save five times. A menu
   * entry's work counts too while it runs: it can start during a save, which mustn't say "Saved" over it.
   */
  private queued = 0;
  /**
   * Whether a tap that opens one of MPMB's menus waits in line or has its menu open. A second such tap then
   * does nothing: on a slower iPad a player can tap ··· again before the menu shows,
   * the second menu then opened right after the first was answered, and "Delete line" took the next item too.
   */
  private menuInLine = false;

  /**
   * The page is going away or out of sight (another app on the iPad): saves what isn't saved yet. Changes
   * in line save after the last of them anyway; this covers a change nothing saved after.
   */
  flush(): void {
    const open = this.current;
    if (!open || !this.dirty || this.queued > 0 || readOnly(open.status)) {
      void this.sync.now();
      return;
    }
    const before = this.running;
    const save = async (): Promise<void> => {
      await before;
      try {
        await this.saveOpen();
      } catch (err) {
        this.failed(err);
      }
      // The sync's pacing would wait a few seconds more; the page may be gone by then.
      void this.sync.now();
    };
    this.running = save();
  }

  /**
   * Waits until everything done so far is stored: changes on the open sheet, an import, an opening. False when the open
   * sheet's last change couldn't be saved.
   */
  async stored(): Promise<boolean> {
    this.flush();
    await this.lineEnd();
    return !(this.dirty && this.current?.status === 'error');
  }

  /**
   * Clicks one of MPMB's bookmarks; what the scripts change is saved right after. The title names a menu of
   * MPMB's that the bookmark opens. With `back` MPMB's windows get the arrow to the menu the bookmark was picked
   * from, which opens that menu again once the scripts are done.
   */
  async runMenu(path: string[], menuTitle?: string, back?: Back): Promise<void> {
    let returns = false;
    const run = async (): Promise<void> => {
      returns = await this.popUps.withWayBack(back, () =>
        this.popUps.titled(menuTitle, () => this.client.bookmark(path)),
      );
    };
    const done = (): void => {
      if (returns) back?.go();
    };
    // MPMB's "Reset" empties the whole sheet ("Start over" in the Sheet menu, or from MPMB's full menu). The
    // sheet as saved before it becomes a restore point, but only once the player said Yes to MPMB's question:
    // a "No" mustn't push out the oldest of the three points. The answer itself
    // stays inside the scripts, so "Yes" is told by the sheet having changed.
    if (!path.some((name) => name.trim() === RESET)) return this.work(run, done);
    await settled(this.running);
    const saved = await this.savedCopy(this.current);
    return this.work(async () => {
      const before = { ...this.client.fields };
      await run();
      if (saved && fieldsChanged(before, this.client.fields)) await this.keepPoint(saved, 'reset');
    }, done);
  }

  /** Imperial or metric, through MPMB's own units bookmark (the app answers its dialog). */
  setUnits(system: UnitSystem): Promise<void> {
    return this.work(() => this.client.units(system));
  }

  /**
   * New ability score columns, through MPMB's own Ability Scores dialog (the app answers it). In line
   * after the changes before it, like a play view change, so that quick taps on the Build screen all count.
   */
  setScores(changes: ScoreChange[]): Promise<void> {
    if (changes.length === 0) return this.running;
    return this.inLine(() => this.client.scores(changes));
  }

  /**
   * Has MPMB add the ability scores up again, through the same dialog and in line too. It takes the columns as they are
   * once its turn comes and sends none: the page's numbers can be older than a change that went in line before it.
   */
  addUpScores(): Promise<void> {
    return this.inLine(() => this.client.scores([]));
  }

  /**
   * Picks an option of one of MPMB's menus on the Build screen's Choices step (see the worker's `pick`).
   * In line like setScores, so that three quick taps on invocations pick three.
   */
  pick(field: string, answer: string): Promise<void> {
    return this.inLine(() => this.client.pick(field, answer));
  }

  /** The same for one of MPMB's bookmarks (its "Functions" menu), as `path` names it. */
  pickBookmark(path: string[], answer: string): Promise<void> {
    return this.inLine(() => this.client.pickBookmark(path, answer));
  }

  /**
   * The Spells step's picks through MPMB's spell dialogs, then MPMB makes the spell sheet pages again. In line
   * after the changes before it, like setScores.
   */
  setSpells(picks: SpellPicks[], sheet: SpellSheetPicks | null): Promise<void> {
    return this.inLine(() => this.client.setSpells(picks, sheet));
  }

  /** Runs a worker command after the work before it, then shows and saves what it changed. */
  private inLine(job: () => Promise<unknown>): Promise<void> {
    const open = this.current;
    if (!open || readOnly(open.status)) return this.running;
    return this.queue(open, async () => {
      await job();
    });
  }

  /**
   * Puts work on the open sheet in line after the work before it; the fields then show what it changed.
   * Only the last piece of work in line saves, for all of them. `onFail` tidies up after
   * a failure, before the error note.
   */
  private queue(
    open: OpenCharacter,
    job: () => Promise<void>,
    onFail?: () => void,
    own: Set<string> = new Set(),
  ): Promise<void> {
    this.queued++;
    // At once, not when its turn comes: the work before it may still be saving, and its "Saved" would tell
    // the player this change is kept, while a reload right then loses it.
    if (this.current === open && open.status === 'saved') open.status = 'working';
    const before = this.running;
    const run = async (): Promise<void> => {
      await before;
      try {
        try {
          if (this.current !== open || readOnly(open.status)) return;
          open.status = 'working';
          await this.followingMaxHp(job, own);
          open.fields = this.shownFields();
        } finally {
          this.queued--;
        }
        if (this.queued === 0) await this.saveOpen();
      } catch (err) {
        onFail?.();
        this.stopped(open, err);
      }
    };
    this.running = run();
    return this.running;
  }

  /**
   * Reads something from the open sheet after the work before it (a change in line may add a class); null without
   * an open character, or when the sheet failed. A failed read tells the player why.
   */
  private async read<T>(ask: () => Promise<T>): Promise<T | null> {
    const open = this.current;
    await this.running;
    if (!open || this.current !== open || readOnly(open.status)) return null;
    try {
      return await ask();
    } catch (err) {
      this.note('error', this.explain(err));
      return null;
    }
  }

  /** What the Build screen offers and shows. */
  builderInfo(): Promise<BuilderInfo | null> {
    return this.read(() => this.client.builder());
  }

  /** The companion templates and creatures the sheet's lists offer, for "Add a companion". */
  companionOptions(): Promise<CompanionTemplate[] | null> {
    return this.read(() => this.client.companionOptions());
  }

  /** The creatures MPMB's "Add Wild Shape" menu offers, for "Add a Wild Shape form". */
  wildShapeOptions(): Promise<Beast[] | null> {
    return this.read(() => this.client.wildShapeOptions());
  }

  /** One magic item of MPMB's list by its name, for the Lager; null also when MPMB doesn't know it. */
  magicItem(name: string): Promise<MagicItemDetail | null> {
    return this.read(() => this.client.magicItem(name));
  }

  /** The magic item whose name is most like one MPMB doesn't know, for the Lager; null when none is like it. */
  similarMagicItem(name: string): Promise<SimilarMagicItem | null> {
    return this.read(() => this.client.similarMagicItem(name));
  }

  /** What MPMB's spell dialogs offer and hold, for the Spells step. */
  spellsInfo(): Promise<SpellsInfo | null> {
    return this.read(() => this.client.spells());
  }

  /** The open sheet's add-on scripts with their code, for the "Add-on scripts" window. */
  scriptFiles(): Promise<ScriptFiles | null> {
    return this.read(() => this.client.scriptFiles());
  }

  /**
   * The script files the other characters in this browser carry (all of them while none is open, as in the game master's
   * area), each script once (by its iFileName), the last changed character's version first. Read from their saved sheets
   * as data; nothing of theirs runs until the player adds it.
   */
  async otherScripts(): Promise<OtherScript[]> {
    const store = this.store;
    if (!store) return [];
    const others = this.characters.filter((meta) => meta.id !== this.current?.meta.id && meta.addOns.files.length > 0);
    // One character that can't be read (or holds a script too large to parse) leaves out only its scripts.
    const stored = await Promise.all(others.map((meta) => store.get(meta.id).catch(() => undefined)));
    const all = stored.flatMap((character) =>
      character
        ? parseScriptFiles(String(character.data.fields[SCRIPT_FILES_FIELD]?.value ?? '')).map((file) => ({
            ...file,
            owner: character.meta.name || this.t.unnamed,
          }))
        : [],
    );
    // Files without an iFileName can't be told apart from a version of another; they're kept by their key.
    const seen = new Set<string>();
    return all.filter((file) => {
      const id = scriptName(file.text)?.toLowerCase() ?? file.key;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  /**
   * Removes and adds script files through MPMB's own files dialog (see the worker's setScripts). `quiet`
   * for a file the app writes itself (own spells): MPMB's note and its Source Selection don't come up.
   */
  setScripts(changes: ScriptChanges, quiet = false): Promise<void> {
    return this.work(() => this.client.setScripts(changes, quiet));
  }

  /** The guide for new players switched on or off on the Build screen: MPMB's Changes reminders follow it. */
  setGuide(on: boolean): void {
    this.filled = [];
    if (this.current && this.current.status !== 'opening' && this.current.status !== 'elsewhere')
      void this.client.guide(on).catch(() => undefined);
  }

  /** Opens MPMB's own dialog for pasted code, which the player fills in. */
  pasteScript(): Promise<void> {
    return this.work(() => this.client.pasteScript());
  }

  /**
   * Puts a picture file on the open sheet as its portrait or symbol (scaled down first), or takes the
   * picture off (null). False when the browser can't read the file; nothing changes then.
   */
  async setImage(slot: ImageSlot, file: Blob | null): Promise<boolean> {
    let image: SheetImage | null = null;
    if (file) {
      try {
        image = await fitPicture(file);
      } catch {
        return false;
      }
    }
    const open = this.current;
    if (!open) return false;
    // In line, not work(): a tap on "Remove" right after typing in a box comes while that box's change
    // is still saving, and work() would drop it.
    await this.inLine(async () => {
      await this.client.setImage(slot, image);
      const { [slot]: _old, ...others } = open.images;
      open.images = image ? { ...others, [slot]: image } : others;
      // Another portrait has its face elsewhere.
      const { face, ...homebrew } = open.meta.homebrew ?? {};
      if (slot === 'portrait' && face) open.meta = { ...open.meta, homebrew: copyHomebrew(homebrew) };
      this.dirty = true;
    });
    return true;
  }

  /**
   * One piece of work on the open sheet that isn't a play view change (a menu entry, the units); saved after.
   * `done` runs once the job is over, without waiting for the save's writing: with nothing to save, the sheet takes
   * changes again by then.
   */
  private work(job: () => Promise<unknown>, done?: () => void): Promise<void> {
    const open = this.current;
    if (!open || ['opening', 'working', 'elsewhere', 'readonly'].includes(open.status)) return this.running;
    this.clearNotes();
    open.status = 'working';
    this.queued++;
    const run = async (): Promise<void> => {
      try {
        try {
          await this.followingMaxHp(job);
        } finally {
          this.queued--;
        }
        const saving = this.saveOpen();
        done?.();
        await saving;
      } catch (err) {
        this.stopped(open, err);
      }
    };
    this.running = run();
    return this.running;
  }

  /**
   * Runs a change on the open sheet; when it changed the maximum hit points (a level, Constitution, a feat),
   * MPMB's "current maximum" box moves along (see followMaxHp). Here rather than in the level-up buttons:
   * MPMB raises the maximum from many places, and every one of them would leave the box behind.
   * Attack rows' boxes the player set by hand come back the same way when MPMB set them again (a new
   * level recalculates the weapons); `own` names the fields the change wrote itself, which stay.
   */
  private async followingMaxHp(job: () => Promise<unknown>, own: Set<string> = new Set()): Promise<void> {
    const before = { ...this.client.fields };
    await job();
    for (const [name, text] of Object.entries(followMaxHp(before, this.client.fields)))
      await this.client.edit(name, text);
    const choices = readChoices(this.current?.meta.homebrew?.attackChoices);
    for (const step of keepChoices(before, this.client.fields, choices, own)) {
      if ('edit' in step) await this.client.edit(step.edit, step.text);
      else await this.client.click(step.click);
    }
    this.dropGoneWeaponMarks();
  }

  /**
   * A weapon's own attack mark goes when the weapon leaves the sheet, so the same weapon added again later starts
   * unmarked. Kept with the save that follows the change.
   */
  private dropGoneWeaponMarks(): void {
    const open = this.current;
    if (!open?.meta.homebrew?.weaponEdges) return;
    const weapons = readAttacks(this.client.fields).map((attack) => attack.name);
    const kept = keptWeaponMarks(readWeaponMarks(open.meta.homebrew.weaponEdges), weapons);
    if (!kept) return;
    const weaponEdges = Object.keys(kept).length ? kept : undefined;
    open.meta = { ...open.meta, homebrew: copyHomebrew({ ...open.meta.homebrew, weaponEdges }) };
  }

  /**
   * Makes the play view's changes, in order, through MPMB's own field events, and saves after. Taps
   * that come quickly queue up behind each other instead of being dropped like a second menu click.
   */
  change(steps: Step[] | StepsFrom): Promise<void> {
    if (typeof steps === 'function') return this.changeFrom(steps);
    const open = this.current;
    if (!open || readOnly(open.status) || steps.length === 0) return this.running;
    const opensMenu = steps.some((step) => 'menuTitle' in step && step.menuTitle !== undefined);
    if (opensMenu && this.menuInLine) return this.running;
    const id = this.nextChange++;
    const next = expected(open.fields, steps);
    steps.forEach((step) => {
      const name = fieldOf(step);
      const view = next[name];
      if (view) this.waiting.set(name, { value: view.value, change: id });
    });
    open.fields = next;
    const make = async (): Promise<void> => {
      await this.make(steps);
      this.waiting.forEach((wait, name) => {
        if (wait.change === id) this.waiting.delete(name);
      });
    };
    const own = new Set(steps.map(fieldOf));
    const done = this.queue(open, make, () => this.waiting.clear(), own);
    if (!opensMenu) return done;
    this.menuInLine = true;
    // queue() never rejects (it reports failures itself), so this runs once the menu's work is over.
    return done.finally(() => (this.menuInLine = false));
  }

  /** The steps' field events, one after the other: each may change what the next one finds. */
  private async make(steps: Step[]): Promise<void> {
    for (const step of steps) {
      if ('edit' in step) await this.client.edit(step.edit, step.text, step.cancelable);
      else if ('answer' in step) {
        if (!isShown(this.client.fields, step.toShow)) await this.client.pick(step.click, step.answer);
      } else await this.popUps.titled(step.menuTitle, () => this.client.click(step.click, 0, step.shift, step.newRow));
    }
  }

  /**
   * `change` for steps that can't be known yet. The worker's own fields count, without the values of changes still in
   * line: next to MPMB's old total, such a value would be counted twice. So the page shows these steps only once made.
   */
  private changeFrom(stepsFrom: StepsFrom): Promise<void> {
    const open = this.current;
    if (!open || readOnly(open.status)) return this.running;
    const own = new Set<string>();
    const make = async (): Promise<void> => {
      const steps = stepsFrom(this.client.fields);
      steps.forEach((step) => own.add(fieldOf(step)));
      await this.make(steps);
    };
    return this.queue(open, make, () => this.waiting.clear(), own);
  }

  /**
   * `change` for one character by id, for work that waited for something else first (the Lager's answer): the player
   * may have opened another character meanwhile, whose rows the steps don't mean. Its fields once MPMB is done, or
   * null when that character isn't the open one (any more).
   */
  async changeOn(id: string, steps: Step[]): Promise<FieldViews | null> {
    if (this.current?.meta.id !== id) return null;
    await this.change(steps);
    return this.current?.meta.id === id ? this.current.fields : null;
  }

  /**
   * The worker's fields with the values of changes still waiting in line on top. Without them the
   * worker's update after the first of several quick taps would show the old count again, and the
   * next tap would count from there. Waiting values are absolute (a click is stored as the value it
   * leads to), so laying them over a field the worker already changed does no harm.
   */
  protected shownFields(): FieldViews {
    const fields = { ...this.client.fields };
    this.waiting.forEach(({ value }, name) => {
      const view = fields[name];
      if (view) fields[name] = { ...view, value, text: undefined };
    });
    return fields;
  }

  /** Work on the open sheet failed: it takes no changes until it is opened again. */
  private stopped(open: OpenCharacter, err: unknown): void {
    // Another tab or device has it by now, which stays the reason it takes none.
    if (open.status !== 'elsewhere' && open.status !== 'readonly') open.status = 'error';
    this.failed(err);
  }

  private async saveOpen(): Promise<void> {
    const open = this.current;
    // Taken over on another device while the change ran: from then on that device saves it, not this one.
    if (!open || readOnly(open.status)) return;
    // Another tab took the character over: its saves count from now on, not this tab's.
    if (!this.tabLock.holds(open.meta.id)) return;
    if (!this.dirty) {
      open.status = this.settledStatus();
      return;
    }
    open.status = 'saving';
    const data = await this.client.save();
    // Asked each time: "Add Extra Materials" in the Sheet menu adds and removes scripts in the open sheet.
    const addOns = await this.client.addOns();
    const meta = describeCharacter(data, addOns, open.meta);
    // Asked again: another tab may have taken the character over while the engine was busy. That tab has
    // read the character already, and a write now would leave it showing an older one than is saved. The same for
    // another device, whose copy would then clash with the one written here.
    if (readOnly(open.status) || !this.tabLock.holds(open.meta.id)) return;
    await this.save({ meta, data });
    this.dirty = false;
    // What isn't on the sheet (the ult charges, the campaign, the last backup) can have changed while this save ran,
    // with a write of its own after this one: kept as it is now, or the next save would write the old one back.
    const latest = [meta.updated, open.meta.updated].sort().at(-1)!;
    open.meta = describeCharacter(data, addOns, open.meta, new Date(latest));
    if (!readOnly(open.status)) open.status = this.settledStatus();
    await this.refresh();
  }

  /** After a save: "saved" only when no change came in line meanwhile; that one saves after its own work. */
  private settledStatus(): 'saved' | 'working' {
    return this.queued > 0 ? 'working' : 'saved';
  }
}
