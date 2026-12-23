// Ways back for the open character: its restore points (store/restore-points.ts) and rolling back to one, and the
// update onto a newer version of the sheet, with the copy from before that the player can go back to.
import type { AddOns } from '../engine/add-ons.ts';
import { sheetChanges } from '../engine/sheet-changes.ts';
import type { FieldValues } from '../engine/sheet-changes.ts';
import { SHEET_ID } from '../engine/sheet-id.ts';
import type { SheetPack } from '../engine/sheet-pack.ts';
import { fill } from '../i18n.ts';
import { UpdateLeft } from '../session-texts.ts';
import { describeCharacter } from '../store/characters.ts';
import type { PreviousVersion, SheetUpdate, StoredCharacter } from '../store/characters.ts';
import type { PointReason, RestorePoint } from '../store/restore-points.ts';
import { EngineClient } from '../worker/client.ts';
import { readOnly } from './types.ts';
import type { OpenCharacter } from './types.ts';
import { settled } from './core.svelte.ts';
import { CLOSED_POP_UPS, SessionImport } from './import.ts';

export abstract class SessionPoints extends SessionImport {
  /** The character a rollback opens again, which takes no "opened" point. */
  protected rolledBack: string | null = null;

  /**
   * Keeps a restore point of a saved character. A point that can't be written (the disk is full) mustn't stop
   * what the player is doing, so a failure only goes to the console.
   */
  protected async keepPoint(character: StoredCharacter, reason: PointReason): Promise<void> {
    try {
      await this.store?.addPoint($state.snapshot(character), reason);
    } catch (err) {
      console.warn('No restore point:', err);
    }
  }

  /**
   * A restore point of the open character as saved after the work before it: before the Build screen and
   * "Start over" change it.
   */
  takePoint(reason: PointReason): Promise<void> {
    const open = this.current;
    const before = this.running;
    // In line itself, so that a change made right after (the Build screen's first tap) waits for the point.
    const take = async (): Promise<void> => {
      await settled(before);
      const stored = await this.savedCopy(open);
      if (stored) await this.keepPoint(stored, reason);
    };
    this.running = take();
    return this.running;
  }

  /** The open character as saved, while this tab may still change it; null when a point of it can't be kept. */
  protected async savedCopy(open: OpenCharacter | null): Promise<StoredCharacter | null> {
    if (!open || this.current !== open || readOnly(open.status) || !this.tabLock.holds(open.meta.id)) return null;
    return (await this.store?.get(open.meta.id)) ?? null;
  }

  /** The open character's restore points, the newest first. */
  async points(): Promise<RestorePoint[]> {
    const id = this.current?.meta.id;
    return (id && (await this.store?.points(id))) || [];
  }

  /**
   * Rolls the open character back to one of its points, after asking: the sheet as it is now becomes a point
   * itself, so this can be undone. The character opens again on the sheet rolled back to.
   */
  async rollBack(point: RestorePoint, when: string): Promise<void> {
    const open = this.current;
    if (!open || readOnly(open.status) || !this.store) return;
    const answer = await this.popUps.choose({
      title: fill(this.t.rollbackAsk, { when }),
      message: this.t.rollbackAskLine,
      buttons: [
        { value: 'cancel', label: this.t.cancel },
        { value: 'rollback', label: this.t.rollbackButton, primary: true },
      ],
      cancel: 'cancel',
    });
    if (answer !== 'rollback') return;
    const store = this.store;
    const rolled = await this.replaceOpen(open, async () => {
      const current = await store.get(open.meta.id);
      if (!current) return false;
      await store.rollBack(current, $state.snapshot(point));
      this.rolledBack = open.meta.id;
      return true;
    });
    if (rolled) this.note('ok', fill(this.t.rolledBack, { when }));
  }

  /**
   * Has `write` put another copy of the open character into the storage, and opens that one. The sheet on screen takes
   * no changes from before the write on: opening can wait a few seconds for the sync, and a tap on the old sheet
   * meanwhile would save it over the copy just written. False when nothing was written (`write` said so, it failed,
   * or another tab or device has the character); the sheet then goes on as before.
   */
  private async replaceOpen(open: OpenCharacter, write: () => Promise<boolean>): Promise<boolean> {
    const id = open.meta.id;
    // Changes tapped just before still count, also one that comes in line while the others are saved.
    let line: Promise<void>;
    do {
      line = this.running;
      await settled(line);
    } while (line !== this.running);
    const before = open.status;
    // A sheet that failed (`error`) may be exactly why the player goes back.
    const taken = before === 'opening' || before === 'elsewhere' || before === 'readonly';
    if (this.current !== open || taken || !this.tabLock.holds(id)) return false;
    open.status = 'opening';
    let written = false;
    try {
      written = await write();
    } catch (err) {
      this.note('error', this.explain(err));
    }
    if (!written) {
      if (this.current === open && open.status === 'opening') open.status = before;
      return false;
    }
    this.sync.changed();
    await this.refresh();
    this.client.close();
    // Deleted meanwhile (in another tab): nothing to show, and the old sheet mustn't be saved again.
    if (!(await this.open(id)) && this.current === open) open.status = 'error';
    return true;
  }

  /**
   * Opens a character saved on an older sheet version that the app keeps: updated onto the current sheet
   * and saved, with the copy from before kept. When the new sheet has the same form, the
   * character's entries move over as they are (carry-over.ts); otherwise MPMB's import
   * moves it, which needs shared memory. Without it, or when the update fails, it opens on its own version
   * and stays there until the next try.
   */
  protected async openOlder(stored: StoredCharacter, pack: SheetPack, shown: () => boolean): Promise<void> {
    // Loading the older version's pack took a moment: the player may have gone on meanwhile.
    if (!shown()) throw new UpdateLeft();
    const store = this.store;
    const undone = stored.meta.sheetUpdate?.undone === true && stored.meta.sheetUpdate.to === SHEET_ID.version;
    if (!store || undone) {
      await this.client.open(stored.data, pack);
      return;
    }
    const name = stored.meta.name || this.t.unnamed;
    const texts = { name, from: pack.version, to: SHEET_ID.version };
    const busy = this.note('busy', fill(this.t.sheetUpdating, texts));
    try {
      const moved =
        (await this.carry(stored, pack)) ??
        (this.client.answersPopUps
          ? await this.migrate((source) => source.open(stored.data, pack), shown).then(({ migrated, before }) => ({
              before,
              addOns: migrated.result.addOns,
              summary: migrated.result.summary ?? '',
              carried: false,
            }))
          : null);
      if (!moved) {
        this.notes = this.notes.filter((n) => n.id !== busy);
        await this.client.open(stored.data, pack);
        return;
      }
      // Left while it moved: the client's worker may hold another character by now (see migrate).
      if (!shown()) throw new UpdateLeft();
      const data = await this.client.save();
      const changes = sheetChanges(moved.before, await this.client.values(), {
        from: pack.version,
        to: SHEET_ID.version,
      });
      const sheetUpdate: SheetUpdate = {
        from: pack.version,
        to: SHEET_ID.version,
        date: new Date().toISOString(),
        seen: false,
        changes: changes.length,
        ...(moved.carried ? { carried: true } : {}),
      };
      const meta = describeCharacter(data, moved.addOns, { ...stored.meta, sheetUpdate });
      await store.putUpdated({ meta, data }, { ...stored, summary: moved.summary, changes });
      this.sync.changed();
      if (this.current?.meta.id === meta.id) this.current.meta = meta;
      await this.refresh();
      // The line under the top bar says the rest (CharacterView).
      this.notes = this.notes.filter((n) => n.id !== busy);
    } catch (err) {
      // Left meanwhile (back to the list, or another character): the update stopped before it was saved
      // (putUpdated saves all or none). No fallback sheet for a character no longer shown, and no note
      // saying it is open; the next opening tries again.
      if (err instanceof UpdateLeft || !shown()) {
        this.notes = this.notes.filter((n) => n.id !== busy);
        throw new UpdateLeft();
      }
      this.note('error', fill(this.t.sheetUpdateFailed, { ...texts, reason: this.explain(err) }), busy);
      await this.client.open(stored.data, pack);
    }
  }

  /**
   * Opens the character on the current sheet as it is (the client's `carry`), when the older sheet has the same
   * form; null when it doesn't. What the player saw comes from the old sheet, opened on its own version in a
   * second worker meanwhile: both take a few seconds. No pop-ups and no shared memory needed.
   */
  private async carry(
    stored: StoredCharacter,
    pack: SheetPack,
  ): Promise<{ before: FieldValues; addOns: AddOns; summary: string; carried: true } | null> {
    const source = new EngineClient(CLOSED_POP_UPS, this.newWorker);
    try {
      const seen = source.open(stored.data, pack).then(() => source.values());
      // Not left unhandled while the client's answer comes first (null: the result isn't needed).
      seen.catch(() => undefined);
      const carried = await this.client.carry(stored.data, pack);
      if (!carried.result) return null;
      return { before: await seen, addOns: carried.result.addOns, summary: '', carried: true };
    } finally {
      source.close();
    }
  }

  /** The open character's last update: what changed, MPMB's notes and the copy from before. */
  async updateDetails(): Promise<PreviousVersion | null> {
    const id = this.current?.meta.id;
    return (id && (await this.store?.previous(id))) || null;
  }

  /** The player keeps the update: the line and the list's mark go. */
  async keepUpdate(): Promise<void> {
    const open = this.current;
    const update = open?.meta.sheetUpdate;
    if (!open || !update || !this.store) return;
    open.meta = { ...open.meta, sheetUpdate: { ...update, seen: true } };
    await this.store.putMeta($state.snapshot(open.meta));
    await this.refresh();
  }

  /**
   * The player goes back to the copy from before the update (changes made since are lost): it opens again on
   * its old sheet and stays there until the player updates it again (updateAgain).
   */
  async undoUpdate(): Promise<void> {
    const open = this.current;
    const update = open?.meta.sheetUpdate;
    const store = this.store;
    if (!open || !update || !store) return;
    const id = open.meta.id;
    const back = await this.replaceOpen(open, async () => {
      const previous = await store.previous(id);
      if (!previous) return false;
      const { parked: _parked, ...rest } = update;
      const meta = { ...previous.meta, sheetUpdate: { ...rest, seen: true, undone: true } };
      await store.put({ meta, data: previous.data });
      return true;
    });
    // Kept until its sheet is on screen: should the opening fail, it is still there.
    if (back && this.current?.meta.id === id && !readOnly(this.current.status)) await store.dropPrevious(id);
  }

  /** A character whose update was undone tries again, as when it first opened on the new sheet. */
  async updateAgain(): Promise<void> {
    const open = this.current;
    const update = open?.meta.sheetUpdate;
    const store = this.store;
    if (!open || !update?.undone || !store) return;
    await this.replaceOpen(open, async () => {
      const { parked: _parked, ...rest } = update;
      await store.putMeta({ ...$state.snapshot(open.meta), sheetUpdate: { ...rest, undone: false } });
      return true;
    });
  }

  /**
   * A character whose update was undone: the player closes the line that offers it again ("Not now"). The
   * offer moves to the Sheet menu (an entry under what the player does) until they update.
   */
  async parkUpdate(): Promise<void> {
    const open = this.current;
    const update = open?.meta.sheetUpdate;
    if (!open || !update?.undone || !this.store) return;
    open.meta = { ...open.meta, sheetUpdate: { ...update, parked: true } };
    await this.store.putMeta($state.snapshot(open.meta));
    this.sync.changed();
    await this.refresh();
  }

  /** Opens a saved character (open.ts): a rollback and an update taken back show the character again. */
  abstract open(id: string, steal?: boolean): Promise<boolean>;
}
