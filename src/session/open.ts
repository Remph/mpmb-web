// Opening and leaving one character, and who may change it: this tab or another (store/tab-lock.ts), this device or
// another of the player's (the lease, sync/sync.svelte.ts).
import { SHEET_ID } from '../engine/sheet-id.ts';
import { loadSheetPack } from '../sheet-versions.ts';
import { fill } from '../i18n.ts';
import { UpdateLeft } from '../session-texts.ts';
import type { Clash } from '../sync/sync.svelte.ts';
import type { Lease } from '../sync/api.ts';
import type { CharacterMeta, StoredCharacter } from '../store/characters.ts';
import { readOnly } from './types.ts';
import type { OpenCharacter } from './types.ts';
import { SessionPoints } from './points.svelte.ts';

export abstract class SessionOpen extends SessionPoints {
  /** Whether the guide for new players is on for this character (the page's guide state; none in tests). */
  guidedFor: (id: string) => boolean = () => false;
  /** The device that has the open character open, while this one only shows it (`readonly`). */
  private watching: Lease | null = null;

  /**
   * Opens a saved character; false when it isn't saved here. Open in another tab, it shows only a line
   * offering to take it over (`steal`: take it from that tab, which stops saving).
   */
  async open(id: string, steal = false): Promise<boolean> {
    this.openingId = id;
    try {
      return await this.openNow(id, steal);
    } finally {
      if (this.openingId === id) this.openingId = null;
    }
  }

  /**
   * The character an open() is busy with: the sync's round before it opens may bring a newer copy, which that
   * opening shows anyway (showNewer stays out of its way).
   */
  private openingId: string | null = null;

  private async openNow(id: string, steal: boolean): Promise<boolean> {
    this.clearNotes();
    const found = await this.store?.get(id);
    if (!found) return false;
    this.waiting.clear();
    if (!(await this.tabLock.take(id, steal))) {
      this.current = { meta: found.meta, fields: {}, menu: [], status: 'elsewhere', images: {} };
      this.note('info', this.t.openElsewhere, undefined, {
        action: { label: this.t.takeOver, run: () => void this.takeOver() },
      });
      return true;
    }
    const watching = await this.holdOnDevices(found.meta, steal);
    // Read again: another tab may have saved while the lock changed hands, and the sync may have brought a
    // newer copy from another device.
    const stored = (await this.store?.get(id)) ?? found;
    // Opened again right after a rollback: the rollback kept the way back already, and a point of the sheet
    // just rolled back to would only push out an older one.
    if (this.rolledBack === id) this.rolledBack = null;
    else if (!watching) await this.keepPoint(stored, 'opened');
    await this.openSheet(stored, watching);
    return true;
  }

  /**
   * With sync on: holds the character for this device (`takeOver`: from the device that has it open), asking
   * "Read only or Take over" when another device has it, then fetches the newest copy. Returns that other device
   * when the player chose to only read it here, otherwise null.
   */
  private async holdOnDevices(meta: CharacterMeta, takeOver: boolean): Promise<Lease | null> {
    this.watching = null;
    // Auto sync off: nothing to hold or fetch; the player syncs by hand from the start page.
    if (!this.sync.on || !this.sync.auto) return null;
    let hold = await this.sync.hold(meta.id, takeOver);
    if (!hold.held && 'lease' in hold) {
      const lease = hold.lease;
      const answer = await this.popUps.choose({
        title: fill(this.t.syncOpenOnTitle, { device: lease.device }),
        message: fill(this.t.syncOpenOn, {
          name: meta.name || this.t.unnamed,
          device: lease.device,
          time: this.clock(lease.since),
        }),
        hint: fill(this.t.syncOpenOnHint, { device: lease.device }),
        buttons: [
          { value: 'read', label: this.t.syncReadOnly },
          { value: 'take', label: this.t.takeOver, primary: true },
        ],
        cancel: 'read',
      });
      if (answer === 'take') hold = await this.sync.hold(meta.id, true);
      if (!hold.held && 'lease' in hold) this.watching = hold.lease;
    }
    // The newest copy before it opens; offline it opens as saved here.
    if (hold.held || 'lease' in hold) await this.sync.round(true);
    return this.watching;
  }

  /**
   * Two copies of a character went apart (sync): the player picks the one every device uses, like a game's cloud
   * save. The newer one is the main button, but only a suggestion: the newer copy may be a try-out.
   */
  protected async pickCopy(clash: Clash): Promise<'here' | 'there' | 'later'> {
    const t = this.t;
    const name = clash.name || t.unnamed;
    const device = clash.device ?? t.syncAnotherDevice;
    const when = (at: number) =>
      new Date(at).toLocaleString(t.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const hereNewer = Date.parse(clash.here) >= clash.there;
    return this.popUps.choose<'here' | 'there' | 'later'>({
      title: fill(t.syncClashTitle, { name }),
      message: fill(t.syncClashMessage, { name, device }),
      // Two saves in the same minute look alike: the newer one says so.
      lines: [
        fill(t.syncClashHere, { when: when(Date.parse(clash.here)) }) + (hereNewer ? ` · ${t.syncClashNewer}` : ''),
        fill(t.syncClashThere, { device, when: when(clash.there) }) + (hereNewer ? '' : ` · ${t.syncClashNewer}`),
      ],
      hint: t.syncClashHint,
      buttons: [
        { value: 'later', label: t.syncClashLater },
        { value: 'there', label: fill(t.syncClashTakeThere, { device }), primary: !hereNewer },
        { value: 'here', label: t.syncClashKeepHere, primary: hereNewer },
      ],
      cancel: 'later',
    });
  }

  /** A time of day as the player's language writes it ("19:42"). */
  private clock(at: number): string {
    return new Date(at).toLocaleTimeString(this.t.locale, { hour: '2-digit', minute: '2-digit' });
  }

  /**
   * Opens a character's sheet in the engine. `watching`: another device has it open, so it is shown read-only
   * with a line offering to take it over.
   */
  private async openSheet(stored: StoredCharacter, watching: Lease | null): Promise<void> {
    const id = stored.meta.id;
    this.current = { meta: stored.meta, fields: {}, menu: [], status: 'opening', images: { ...stored.data.images } };
    // This opening, not a later one of the same character (read back: Svelte's state wraps the object).
    const shown = this.current;
    try {
      const from = stored.data.info.SheetVersion;
      const pack = from && from !== SHEET_ID.version ? await loadSheetPack(from) : null;
      // Read only: no update onto the new sheet either (it saves), the device that has it does that.
      if (pack && !watching) await this.openOlder(stored, pack, () => this.current === shown);
      else await this.client.open(stored.data, pack ?? undefined, this.guidedFor(id));
      this.dirty = false;
      if (this.current?.meta.id === id) {
        this.current.fields = { ...this.client.fields };
        this.current.menu = this.client.menu;
        this.current.status = watching ? 'readonly' : 'saved';
      }
      if (watching) this.sayReadOnly(watching, this.t.syncReadOnlyLine);
    } catch (err) {
      // Left during an update: nothing to say, the next opening tries again.
      if (err instanceof UpdateLeft) return;
      if (this.current?.meta.id === id) this.current.status = 'error';
      this.failed(err);
    }
  }

  /** The line under the top bar while another device has the open character, with the way to take it over. */
  private sayReadOnly(lease: Lease, text: string): void {
    this.note('info', fill(text, { device: lease.device, time: this.clock(lease.since) }), undefined, {
      action: { label: this.t.takeOver, run: () => void this.takeOver() },
    });
  }

  /** The sync brought a newer copy of the character shown read-only here: show that one. */
  protected async showNewer(id: string): Promise<void> {
    const open = this.current;
    if (open?.meta.id !== id || !readOnly(open.status) || this.openingId === id) return;
    await this.running;
    const stored = await this.store?.get(id);
    if (!stored || this.current !== open) return;
    this.client.close();
    const notes = this.notes;
    await this.openSheet(stored, this.watching);
    // The same read-only line as before, not a second one.
    if (this.watching) this.notes = notes;
  }

  /** Another device deleted the character open here: back to the list, saying so. */
  protected removedElsewhere(id: string): void {
    const open = this.current;
    if (open?.meta.id !== id) return;
    open.status = 'elsewhere';
    this.waiting.clear();
    location.hash = '#/';
    this.note('info', fill(this.t.syncDeletedElsewhere, { name: open.meta.name || this.t.unnamed }), undefined, {
      keep: true,
    });
  }

  /** Another device took over the open character: this one stops saving it and shows it read-only. */
  protected lostToOtherDevice(id: string, lease: Lease): void {
    const open = this.current;
    if (open?.meta.id !== id) return;
    this.watching = lease;
    open.status = 'readonly';
    this.waiting.clear();
    this.sayReadOnly(lease, this.t.syncTakenOn);
  }

  /** Another tab took over the open character: this one stops saving it and says so. */
  protected lostToOtherTab(id: string): void {
    const open = this.current;
    if (open?.meta.id !== id) return;
    open.status = 'elsewhere';
    this.waiting.clear();
    this.note('info', this.t.takenElsewhere, undefined, {
      action: { label: this.t.takeOver, run: () => void this.takeOver() },
    });
  }

  /**
   * How the top bar says the open character's state at the service: `synced` (sent), `waiting` (goes out in a
   * moment), `offline` (waits on this device: the service didn't answer, or auto sync is off); null without sync.
   */
  syncMark(open: OpenCharacter): 'synced' | 'waiting' | 'offline' | null {
    const mark = this.sync.mark(open.meta);
    // Offline, or auto sync off: the change stays on this device for now ("Saved on this device").
    return mark === 'waiting' && (this.sync.state === 'offline' || !this.sync.auto) ? 'offline' : mark;
  }

  /** The open character is open in another tab: this tab takes it over, and the other one stops saving it. */
  async takeOver(): Promise<void> {
    const id = this.current?.meta.id;
    if (!id) return;
    await this.running;
    this.client.close();
    await this.open(id, true);
  }

  /**
   * After a failed action the character takes no changes (the engine's state is unsure): opening it again
   * loads what was saved last, without the way back through the list.
   */
  async reopen(): Promise<void> {
    const id = this.current?.meta.id;
    if (!id) return;
    await this.running;
    this.client.close();
    await this.open(id);
  }

  /**
   * A failed action's note, with the button that opens the character again.
   * Nothing to say when another tab took the character over meanwhile: that has its own line.
   */
  protected failed(err: unknown): void {
    const open = this.current;
    if (open?.status === 'elsewhere' || open?.status === 'readonly') return;
    if (!open) {
      this.note('error', this.explain(err));
      return;
    }
    const reason = this.explain(err);
    // The reason may come without a full stop (an engine message): the hint is a sentence of its own.
    const stop = /[.!?…]$/.test(reason) ? '' : '.';
    this.note('error', `${reason}${stop} ${this.t.reopenHint}`, undefined, {
      action: { label: this.t.reopen, run: () => void this.reopen() },
    });
  }

  /** Leaves the open character, after the last action on it is saved. */
  async close(): Promise<void> {
    await this.running;
    this.client.close();
    this.tabLock.free();
    // The last changes go out before the lease (release() waits for this round).
    void this.sync.now(true);
    if (this.current) this.sync.release(this.current.meta.id);
    this.watching = null;
    this.current = null;
    this.clearNotes();
  }
}
