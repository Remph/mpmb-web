// Characters as files and on other devices: delete, back up, restore, fill the player's own PDF, and signing this device
// in to the sync or out of it.
import { SHEET_ID } from '../engine/sheet-id.ts';
import { isOtherSheetType } from '../engine/sheet-types.ts';
import { keptVersions, loadSheetPack } from '../sheet-versions.ts';
import { counted, fill } from '../i18n.ts';
import { backupFileName, filledPdfName, makeBackup, planRestore, readBackup } from '../store/backup.ts';
import { backupFailureText, restoreLines } from '../session-texts.ts';
import type { SyncConnect, SyncJoin } from '../sync/sync.svelte.ts';
import type { CharacterMeta, StoredCharacter } from '../store/characters.ts';
import { EngineClient, EngineError } from '../worker/client.ts';
import { download } from '../download.ts';
import { SAFE_PICTURE } from '../play/pictures.ts';
import { readOnly } from './types.ts';
import { CLOSED_POP_UPS } from './import.ts';
import { SessionHomebrew } from './homebrew.svelte.ts';

export abstract class SessionFiles extends SessionHomebrew {
  /** Called after a character is deleted here, so the guide forgets its place in it (App sets it). */
  removed: (id: string) => void = () => {};

  /** Signs this device in with the player's code; on success a line says so and the first round runs. */
  async connectSync(code: string, name: string): Promise<SyncConnect> {
    await this.started;
    this.clearNotes();
    const result = await this.sync.connect(code, name);
    if (result === 'ok') this.note('ok', fill(this.t.syncConnected, { player: this.sync.account?.player ?? '' }));
    return result;
  }

  /** Opens an invite link on this device: the player's code is made here, and the first round runs. */
  async joinSync(invite: string, name: string): Promise<SyncJoin> {
    await this.started;
    this.clearNotes();
    const result = await this.sync.join(invite, name);
    if (typeof result === 'object') this.campaigns.put(result.campaigns);
    return result;
  }

  /**
   * "Forget this device", after asking: the device stops syncing and the synced characters leave this browser
   * (they stay on the player's other devices). Nothing happens while changes here haven't reached the service.
   */
  async forgetThisDevice(): Promise<void> {
    const answer = await this.popUps.choose({
      title: this.t.syncForgetTitle,
      message: this.t.syncForgetMessage,
      buttons: [
        { value: 'cancel', label: this.t.cancel },
        { value: 'forget', label: this.t.syncForgetButton, danger: true },
      ],
      cancel: 'cancel',
    });
    if (answer !== 'forget') return;
    this.clearNotes();
    // The code goes with the device, and nobody else could send what still waits for the Lager.
    const result = (await this.lager.flush()) ? await this.sync.forgetThisDevice() : 'offline';
    if (result === 'ok') this.note('ok', this.t.syncForgotten);
    else {
      const why = {
        offline: this.t.syncForgetOffline,
        waiting: this.t.syncForgetWaiting,
        kept: this.t.syncForgetKept,
        elsewhere: this.t.syncSignedInElsewhere,
      };
      this.note('error', why[result]);
    }
  }

  /** A character's portrait at its full size, for the start page: the list itself only holds the small one. */
  async portraitOf(id: string): Promise<string | null> {
    const src = (await this.store?.get(id))?.data.images?.portrait?.src;
    return src && SAFE_PICTURE.test(src) ? src : null;
  }

  async remove(meta: CharacterMeta): Promise<void> {
    // A synced character goes from every device, not only this browser: the question says so.
    const synced = this.sync.on && !!this.store && (await this.store.syncRecords()).has(meta.id);
    const answer = await this.popUps.choose({
      title: this.t.deleteTitle,
      message: fill(synced ? this.t.deleteConfirmSynced : this.t.deleteConfirm, { name: meta.name || this.t.unnamed }),
      buttons: [
        { value: 'cancel', label: this.t.cancel },
        { value: 'delete', label: this.t.delete, danger: true },
      ],
      cancel: 'cancel',
    });
    if (answer !== 'delete') return;
    // The other tab would save it again with its next change.
    if ((await this.tabLock.openElsewhere([meta.id])).length) {
      this.note('error', fill(this.t.deleteOpenElsewhere, { name: meta.name || this.t.unnamed }));
      return;
    }
    // Another device would save it again with its next change, and bring it back.
    const lease = this.sync.heldElsewhere(meta.id);
    if (lease) {
      this.note('error', fill(this.t.syncDeleteOpenOn, { name: meta.name || this.t.unnamed, device: lease.device }));
      return;
    }
    const store = this.store;
    if (!store) return;
    // Synced: the record stays as a mark until the service has heard of the delete (the other devices then too).
    const record = this.sync.on ? (await store.syncRecords()).get(meta.id) : undefined;
    await store.delete(meta.id, record);
    this.removed(meta.id);
    this.sync.changed();
    await this.refresh();
  }

  /**
   * Asks before the Build screen removes a class: MPMB takes its features away at once, and adding the
   * class again doesn't bring back the choices made for it (nor its place as the first class).
   */
  async confirmRemoveClass(name: string, first: boolean): Promise<boolean> {
    const answer = await this.popUps.choose({
      title: fill(this.t.buildRemoveTitle, { name }),
      message: this.t.buildRemoveConfirm,
      lines: first ? [this.t.buildRemoveFirst] : [],
      buttons: [
        { value: 'cancel', label: this.t.cancel },
        { value: 'remove', label: this.t.buildRemove, danger: true },
      ],
      cancel: 'cancel',
    });
    return answer === 'remove';
  }

  /** Downloads a backup of these characters (all when no ids are given). */
  async backUp(ids?: string[]): Promise<void> {
    if (!this.store) return;
    const store = this.store;
    const wanted = ids ?? this.characters.map((c) => c.id);
    // The open character as saved after its last change (the Sheet menu's backup comes during play).
    if (this.current && wanted.includes(this.current.meta.id)) await this.running;
    const found = await Promise.all(wanted.map((id) => store.get(id)));
    const characters = found.filter((c): c is StoredCharacter => c !== undefined);
    if (!characters.length) return;
    const backup = makeBackup(characters, SHEET_ID);
    download(new Blob([JSON.stringify(backup)], { type: 'application/json' }), backupFileName(characters));
    await this.markBackedUp(characters, backup.created);
  }

  /**
   * Notes the backup in each character's list entry, for the start page's reminder. Not a
   * change: `updated` stays, and so does the list's order.
   */
  private async markBackedUp(characters: StoredCharacter[], date: string): Promise<void> {
    const store = this.store;
    if (!store) return;
    await Promise.all(characters.map(({ meta }) => store.putMeta({ ...meta, lastBackup: date })));
    const open = this.current;
    if (open && characters.some(({ meta }) => meta.id === open.meta.id)) open.meta = { ...open.meta, lastBackup: date };
    await this.refresh();
  }

  /**
   * The open character written into the player's own copy of MPMB's sheet, after the work before
   * it; returns the filled PDF and its file name, or throws an Error whose message the window shows.
   */
  async fillPdf(file: File): Promise<{ pdf: Blob; name: string; converted: boolean }> {
    const open = this.current;
    await this.running;
    if (!open || this.current !== open || readOnly(open.status)) throw new Error(this.t.fillPdfNoSheet);
    try {
      const { result, converted } = await this.fillAny(file);
      return {
        pdf: new Blob([result as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
        name: filledPdfName(open.meta.name),
        converted,
      };
    } catch (err) {
      throw new Error(err instanceof EngineError && !err.code ? err.message : this.explain(err));
    }
  }

  /**
   * The open character in the player's blank PDF. A Colorful A4 sheet is filled as it is; a sheet of
   * another type (sheet-types.ts) of the same version (`converted`) gets the character through MPMB's own
   * import, as a player who changes sheets in Acrobat does: a second worker opens the character as it is saved now, a
   * third opens the player's blank and imports from it, then fills the blank. The client's worker, the
   * character on screen, stays as it is.
   */
  private async fillAny(file: File): Promise<{ result: Uint8Array; converted: boolean }> {
    try {
      return { result: (await this.client.exportPdf(await file.arrayBuffer())).result, converted: false };
    } catch (err) {
      const found = err instanceof EngineError && err.code === 'wrong-sheet' ? err.found : undefined;
      const fits = found && isOtherSheetType(found.type) && found.version === SHEET_ID.version;
      if (!fits || !this.client.answersPopUps) throw err;
      const character = await this.client.save();
      // A character kept on an older sheet (its update undone) is saved as changes to that sheet's blank, so
      // it opens on that version, as in the client's worker; MPMB's import then moves it on, as in Acrobat.
      const from = character.info.SheetVersion;
      const pack = from && from !== SHEET_ID.version ? await loadSheetPack(from) : null;
      const target = new EngineClient(CLOSED_POP_UPS, this.newWorker);
      try {
        await this.migrate((source) => source.open(character, pack ?? undefined), undefined, target, {
          onto: await file.arrayBuffer(),
        });
        return { result: (await target.exportPdf(await file.arrayBuffer())).result, converted: true };
      } finally {
        target.close();
      }
    }
  }

  /** Saves a file to the player's downloads. */
  download(file: Blob, name: string): void {
    download(file, name);
  }

  async restore(file: File): Promise<void> {
    // Before the plan: it compares the backup with the characters saved here, listed once storage is open.
    await this.started;
    this.clearNotes();
    try {
      const backup = readBackup(await file.text(), SHEET_ID, keptVersions());
      const plan = planRestore(backup, this.characters);
      // Date and time to the minute: the seconds made it read like a log.
      const date = new Date(backup.created).toLocaleString(this.t.locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const answer = await this.popUps.choose({
        title: this.t.restoreTitle,
        message: fill(this.t.restoreFrom, { date }),
        lines: restoreLines(plan, this.t),
        buttons: [
          { value: 'cancel', label: this.t.cancel },
          { value: 'restore', label: this.t.restoreButton, primary: true },
        ],
        cancel: 'cancel',
      });
      if (answer !== 'restore') return;
      // The other tab would overwrite a restored character with its next change.
      const elsewhere = await this.tabLock.openElsewhere(backup.characters.map((c) => c.meta.id));
      if (elsewhere.length) {
        const names = backup.characters
          .filter((c) => elsewhere.includes(c.meta.id))
          .map((c) => c.meta.name || this.t.unnamed);
        this.note('error', fill(this.t.restoreOpenElsewhere, { names: names.join(', ') }));
        return;
      }
      // The characters the backup replaces here, kept as they were, so a restore can be rolled back.
      for (const { meta } of backup.characters) {
        const here = await this.store?.get(meta.id);
        if (here) await this.keepPoint(here, 'restore');
      }
      // The file is a backup of them: no reminder until they change again.
      await this.save(...backup.characters.map((c) => ({ ...c, meta: { ...c.meta, lastBackup: backup.created } })));
      await this.refresh();
      this.note('ok', counted(this.t.restoredOne, this.t.restored, backup.characters.length));
    } catch (err) {
      this.note('error', backupFailureText(err, this.t));
    }
  }
}
