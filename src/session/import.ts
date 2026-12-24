// The session's imports: a PDF becomes a saved character, also one of an older sheet version or another sheet type,
// which moves onto the current sheet in a second worker (`migrate`); and a new character on the blank sheet.
import type { AddOns } from '../engine/add-ons.ts';
import type { FieldValues } from '../engine/sheet-changes.ts';
import type { CharacterData } from '../engine/sheet-data.ts';
import { SHEET_ID } from '../engine/sheet-id.ts';
import { isKnownSheetType, isOtherSheetType } from '../engine/sheet-types.ts';
import { loadSheetPack } from '../sheet-versions.ts';
import { fitImages } from '../play/pictures.ts';
import { counted, fill } from '../i18n.ts';
import { UpdateLeft, UpdateStopped, sameNamed } from '../session-texts.ts';
import { describeCharacter } from '../store/characters.ts';
import type { CharacterMeta } from '../store/characters.ts';
import { EngineClient, EngineError } from '../worker/client.ts';
import type { Done, PopUps } from '../worker/client.ts';
import { createLink } from '../worker/link.ts';
import type { Migrated, Opened } from '../worker/protocol.ts';
import { settled, SessionCore } from './core.svelte.ts';

const closed = (): Promise<never> => Promise.reject(new Error('closed'));

/**
 * The old sheet's pop-ups during an update, answered as closed (EngineClient answers a failed pop-up with
 * null): the player sees only the new sheet's.
 */
export const CLOSED_POP_UPS: PopUps = { alert: closed, dialog: closed, menu: closed, openFile: closed };

export abstract class SessionImport extends SessionCore {
  /**
   * Imports each PDF in turn: the worker opens it (running its add-on scripts) and it is saved.
   * Opening a character meanwhile (its card is still there) waits until the batch is done; it used to
   * end the import's worker, and the PDF was lost without a word.
   */
  async importPdfs(files: File[]): Promise<void> {
    const batch = this.importAfter(this.running, files);
    this.running = settled(batch);
    await batch;
  }

  private async importAfter(before: Promise<void>, files: File[]): Promise<void> {
    await this.started;
    await before;
    this.clearNotes();
    // One after the other: each import uses the one engine worker.
    await files.reduce<Promise<void>>(async (previous, file) => {
      await previous;
      await this.importPdf(file);
    }, Promise.resolve());
    await this.refresh();
  }

  private async importPdf(file: File): Promise<void> {
    const busy = this.note('busy', fill(this.t.reading, { file: file.name }));
    try {
      const { opened, from, fromType } = await this.openPdf(file);
      const data = await this.client.save();
      // The PDF's portrait comes as it was put in (up to a few MB): scaled down before it is stored.
      const images = await fitImages(data.images);
      if (images) data.images = images;
      else delete data.images;
      const { addOns } = opened.result;
      const before = await this.sameAs(data, addOns);
      if (before === 'cancel') {
        this.notes = this.notes.filter((n) => n.id !== busy);
        return;
      }
      if (before) {
        // The other tab would write its own copy over the imported one with its next change.
        if ((await this.tabLock.openElsewhere([before.id])).length) {
          this.note('error', fill(this.t.importOpenElsewhere, { name: before.name || this.t.unnamed }), busy);
          return;
        }
        // Kept as it was: the PDF may be the older of the two.
        const here = await this.store?.get(before.id);
        if (here) await this.keepPoint(here, 'import');
      }
      const meta = describeCharacter(data, addOns, before);
      // The spot of the face belongs to the portrait it was picked on.
      if (meta.portrait !== before?.portrait) delete meta.homebrew?.face;
      await this.save({ meta, data });
      // The next PDF of the same batch may be this character again.
      await this.refresh();
      const name = meta.name || this.t.unnamed;
      const count = addOns.files.length + Number(addOns.manual);
      const done = count
        ? counted(this.t.importedAddOnsOne, this.t.importedAddOns, count, { name })
        : fill(this.t.imported, { name });
      const message = fromType
        ? fill(this.t.importedOtherSheet, { name, type: fromType })
        : from
          ? fill(this.t.importedUpdated, { name, from, to: SHEET_ID.version })
          : done;
      this.note('ok', message, busy);
    } catch (err) {
      this.note('error', fill(this.t.importFailed, { file: file.name, reason: this.explain(err) }), busy);
    } finally {
      this.client.close();
    }
  }

  /**
   * Opens a PDF in the client's worker. A PDF of an older sheet version that the app keeps is opened on
   * that version in a second worker and updated onto the current sheet (`from`: its version then). A PDF of
   * another sheet type (Colorful Letter, Printer Friendly; sheet-types.ts) goes the same way, on its own
   * version's scripts, and moves onto Colorful A4 (`fromType`: its sheet type).
   */
  private async openPdf(file: File): Promise<{ opened: Done<Opened>; from: string | null; fromType: string | null }> {
    try {
      return { opened: await this.client.importPdf(await file.arrayBuffer()), from: null, fromType: null };
    } catch (err) {
      const found = err instanceof EngineError && err.code === 'wrong-sheet' ? err.found : undefined;
      if (!found || !isKnownSheetType(found.type) || !this.client.answersPopUps) throw err;
      const other = isOtherSheetType(found.type);
      // A PDF of another type and the current version runs on the current scripts (no pack).
      const pack = other && found.version === SHEET_ID.version ? undefined : await loadSheetPack(found.version);
      if (pack === null) throw err;
      // The bytes moved to the first worker; the file is read again.
      const bytes = await file.arrayBuffer();
      const { migrated } = await this.migrate(
        (source) => source.importPdf(bytes, pack, other),
        undefined,
        this.client,
        other ? {} : undefined,
      );
      return {
        opened: migrated,
        from: found.version === SHEET_ID.version ? null : found.version,
        fromType: other ? found.type : null,
      };
    }
  }

  /**
   * Moves a character from an older version of the sheet onto the current one, with MPMB's own "Import
   * from another sheet": `openOld` opens it on its version in a second worker, which then answers
   * the client's worker as the old document (see the workers' `serve` and `migrate`). The updated
   * character stays open in the client's worker. Needs shared memory (the client answers pop-ups).
   */
  protected async migrate(
    openOld: (source: EngineClient) => Promise<unknown>,
    wanted: () => boolean = () => true,
    /** Where the character goes: the client's worker, or another one (another sheet type to fill). */
    target: EngineClient = this.client,
    /**
     * Between sheet types (sheet-types.ts): `onto`, a blank sheet of another type to import
     * into instead of the current Colorful A4 (fillAny). The spells ticked as prepared come along.
     */
    other?: { onto?: ArrayBuffer },
  ): Promise<{ migrated: Done<Migrated>; before: FieldValues }> {
    const source = new EngineClient(CLOSED_POP_UPS, this.newWorker);
    try {
      await openOld(source);
      // The import leaves out the pictures (the app carries them), so they come from the old sheet.
      const { images } = await source.save();
      // What the player saw, to tell them what the update changed.
      const before = await source.values();
      // MPMB's import between sheet types drops some prepared ticks, or all with the spell sheets it leaves out.
      const prepared = other ? await source.prepared() : [];
      const { port1, port2 } = new MessageChannel();
      const link = createLink();
      await source.serve(port1, link.buffer);
      // Leaving a character closes only the client's worker, not this one: if the player left while the
      // old sheet opened here, the client's worker may hold another character by now and must not be
      // restarted for this update.
      if (!wanted()) throw new UpdateLeft();
      const migrated = await target.migrate(port2, link.buffer, images, other && { ...other, prepared });
      if (migrated.result.summary === null) throw new UpdateStopped(this.t.sheetUpdateStopped);
      return { migrated, before };
    } finally {
      source.close();
    }
  }

  /**
   * A character with the same name is probably the same one, imported again from a newer PDF (its
   * classes may have changed with a level): the player decides whether the import replaces it (keeping
   * its id and creation date).
   */
  private async sameAs(data: CharacterData, addOns: AddOns): Promise<CharacterMeta | null | 'cancel'> {
    const fresh = describeCharacter(data, addOns, null);
    const same = sameNamed(this.characters, fresh.name);
    if (!same) return null;
    const answer = await this.popUps.choose({
      title: this.t.sameCharacterTitle,
      message: fill(this.t.sameCharacter, { name: same.name, classes: same.classes || '–' }),
      buttons: [
        { value: 'cancel', label: this.t.cancel },
        { value: 'both', label: this.t.keepBoth },
        { value: 'replace', label: this.t.replace, primary: true },
      ],
      cancel: 'cancel',
    });
    if (answer === 'cancel') return 'cancel';
    return answer === 'replace' ? same : null;
  }

  /**
   * A new character on the blank sheet, saved at once so it has its place in the list; returns its id
   * (null when storage or the engine failed, with a note). MPMB greets a blank sheet with its welcome
   * and source pop-ups, as in Acrobat; with the guide (`guided`) the Source Selection takes its defaults, and the
   * guide's first step asks about books and add-on scripts instead.
   */
  create(guided = false): Promise<string | null> {
    const making = this.createAfter(this.running, guided);
    // In line like an import: a character tapped in the list meanwhile would end the worker that makes this one.
    this.running = making.then(() => undefined);
    return making;
  }

  private async createAfter(before: Promise<void>, guided: boolean): Promise<string | null> {
    await this.started;
    await settled(before);
    this.clearNotes();
    try {
      await this.client.open(null, undefined, guided);
      const data = await this.client.save();
      const meta = describeCharacter(data, { files: [], manual: false }, null);
      await this.save({ meta, data });
      await this.refresh();
      return meta.id;
    } catch (err) {
      this.note('error', this.explain(err));
      return null;
    } finally {
      this.client.close();
    }
  }
}
