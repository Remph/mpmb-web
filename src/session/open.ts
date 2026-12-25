// Opening and leaving one character, and who may change it: this tab or another (store/tab-lock.ts), this device or
// another of the player's (the lease, sync/sync.svelte.ts).
import { SHEET_ID } from '../engine/sheet-id.ts';
import { homebrew } from '../homebrew/switches.svelte.ts';
import { savesSpells } from '../play/spells.ts';
import { loadSheetPack } from '../sheet-versions.ts';
import { fill } from '../i18n.ts';
import { UpdateLeft } from '../session-texts.ts';
import type { Clash } from '../sync/sync.svelte.ts';
import type { Lease } from '../sync/api.ts';
import type { CharacterMeta, StoredCharacter } from '../store/characters.ts';
import { readOnly } from './types.ts';
import type { OpenCharacter } from './types.ts';
import { SessionPoints } from './points.svelte.ts';

/** While a question holds up an opening: how often it looks whether the question is gone. */
const LOOK_AGAIN_MS = 100;

/** Whether the player is typing somewhere, or has a window open: the page mustn't change under their hands. */
function atThePage(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('dialog[open]') ?? document.activeElement?.matches('input, textarea, select'));
}

export abstract class SessionOpen extends SessionPoints {
  /** Whether the guide for new players is on for this character (the page's guide state; none in tests). */
  guidedFor: (id: string) => boolean = () => false;
  /** The device that has the open character open, while this one only shows it (`readonly`). */
  private watching: Lease | null = null;

  /** Counts the openings and closings: one that waited for the sync gives up when another came after it. */
  private turn = 0;
  /** Closings under way: until the last change is saved, the character is still `current`. */
  private closing = 0;
  /** The last opening, done once its sheet is on screen (or it was given up). */
  private arriving: Promise<unknown> = Promise.resolve();

  /**
   * Opens a saved character; false when it isn't saved here. Open in another tab, it shows only a line
   * offering to take it over (`steal`: take it from that tab, which stops saving). Another opening, or the way back
   * to the list, while this one still waits for the sync takes its place.
   */
  async open(id: string, steal = false): Promise<boolean> {
    const turn = ++this.turn;
    this.opening = id;
    this.reading = null;
    try {
      const arriving = this.openNow(id, steal, () => this.turn === turn);
      this.arriving = Promise.allSettled([arriving]);
      return await arriving;
    } finally {
      if (this.turn === turn) {
        this.opening = null;
        this.reading = null;
      }
    }
  }

  /** `mine`: whether this opening is still the one the player wants. */
  private async openNow(id: string, steal: boolean, mine: () => boolean): Promise<boolean> {
    this.clearNotes();
    const found = await this.store?.get(id);
    if (!found) return false;
    if (!mine()) return true;
    this.waiting.clear();
    const free = await this.tabLock.take(id, steal);
    if (!mine()) return true;
    if (!free) {
      this.current = { meta: found.meta, fields: {}, savedSpells: false, menu: [], status: 'elsewhere', images: {} };
      this.note('info', this.t.openElsewhere, undefined, {
        action: { label: this.t.takeOver, run: () => void this.takeOver() },
      });
      return true;
    }
    await this.holdOnDevices(found.meta, steal, mine);
    if (!mine()) return true;
    // From here on the copy in the storage is the one that opens. A newer one still on its way waits until the sheet is
    // on screen (host.swap): written between the read below and the first save, that save would overwrite it unseen.
    this.reading = id;
    // Read again: another tab may have saved while the lock changed hands, and the sync may have brought a
    // newer copy from another device.
    const stored = await this.store?.get(id);
    if (!mine()) return true;
    // Deleted meanwhile, here in the list or on another device: opening the copy from before would bring it back.
    if (!stored) {
      this.tabLock.free();
      this.sync.release(id);
      return false;
    }
    // Opened again right after a rollback: the rollback kept the way back already, and a point of the sheet
    // just rolled back to would only push out an older one.
    if (this.rolledBack === id) this.rolledBack = null;
    else if (!this.watching) await this.keepPoint(stored, 'opened');
    if (!mine()) return true;
    this.reading = null;
    await this.openSheet(stored, this.watching);
    return true;
  }

  /**
   * With sync on: holds the character for this device (`takeOver`: from the device that has it open), asking
   * "Read only or Take over" when another device has it, then fetches the newest copy. `watching` is that other device
   * when the player chose to only read it here, otherwise null. The service gets a moment for all that; without an
   * answer the copy saved here opens, and the sync goes on behind it.
   */
  private async holdOnDevices(meta: CharacterMeta, takeOver: boolean, mine: () => boolean): Promise<void> {
    this.watching = null;
    // Auto sync off: nothing to hold or fetch; the player syncs by hand from the start page.
    if (!this.sync.on || !this.sync.auto) return;
    let until = Date.now() + this.patience;
    let hold = await this.sync.hold(meta.id, takeOver, this.patience);
    if (!mine()) return;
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
      if (!mine()) return;
      until = Date.now() + this.patience;
      if (answer === 'take') hold = await this.sync.hold(meta.id, true, this.patience);
      if (!mine()) return;
      if (!hold.held && 'lease' in hold) this.watching = hold.lease;
    }
    // The newest copy before it opens; without an answer it opens as saved here.
    if (hold.held || 'lease' in hold) await this.patiently(this.sync.round(true), until);
  }

  /**
   * Waits for the sync's work until that time, and longer only while a question is on screen: which of two copies
   * counts decides what opens. The answer gets its moment too: the synced copy the player took still has to come.
   */
  private async patiently(work: Promise<void>, until: number): Promise<void> {
    let done = false;
    const finished = work.then(() => {
      done = true;
    });
    const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    await Promise.race([finished, pause(Math.max(0, until - Date.now()))]);
    let last = until;
    const looking = async (): Promise<void> => {
      if (this.popUps.entries.length) last = Date.now() + this.patience;
      if (done || Date.now() >= last) return;
      await Promise.race([finished, pause(LOOK_AGAIN_MS)]);
      return looking();
    };
    await looking();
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
    this.current = {
      meta: stored.meta,
      fields: {},
      savedSpells: savesSpells(stored.data.fields),
      menu: [],
      status: 'opening',
      images: { ...stored.data.images },
    };
    // In a campaign this device hasn't heard of yet: its house rules need its name on a tab.
    if (homebrew.outdated && this.sync.auto) void this.campaigns.refresh();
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
        // Lost to another tab or device while the engine was opening it: that stays.
        if (this.current.status === 'opening') this.current.status = watching ? 'readonly' : 'saved';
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
    if (open?.meta.id !== id || !readOnly(open.status) || this.opening === id) return;
    await this.running;
    const stored = await this.store?.get(id);
    if (!stored || this.current !== open) return;
    this.client.close();
    const notes = this.notes;
    await this.openSheet(stored, this.watching);
    // The same read-only line as before, not a second one.
    if (this.watching) this.notes = notes;
  }

  /**
   * A newer copy of the character open here for changes (it opened before the sync had answered): see SyncHost.swap.
   * Its sheet takes no changes from the moment `put` starts, so no save can cross it.
   */
  protected async swapNewer(id: string, asked: boolean, put: () => Promise<boolean>): Promise<boolean> {
    if (asked) {
      // The player took this copy while the one from this device was opening already: after that, or their answer
      // would be dropped and the question come again. (The opening has stopped waiting for the sync by now.)
      await this.arriving;
      await this.running;
    }
    const open = this.current;
    // Left meanwhile: nothing on screen to swap, the copy just comes in.
    if (asked && !this.opening && open?.meta.id !== id) return put();
    if (this.opening === id || open?.meta.id !== id) return false;
    const quiet = open.status === 'saved' && !this.dirty && !this.waiting.size && !this.popUps.entries.length;
    if (this.current !== open || !(asked ? open.status === 'saved' : quiet && !atThePage())) return false;
    open.status = 'opening';
    let written = false;
    try {
      written = await put();
    } finally {
      if (!written && this.current === open) open.status = 'saved';
    }
    const stored = written ? await this.store?.get(id) : undefined;
    if (!stored || this.current !== open) return written;
    this.client.close();
    // Read only when another device turned out to have it while the copy was written.
    await this.openSheet(stored, this.watching);
    return true;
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

  /**
   * Another device has the open character (`taken`: took it over): this one stops saving it and shows it read-only.
   */
  protected lostToOtherDevice(id: string, lease: Lease, taken: boolean): void {
    const open = this.current;
    // Its sheet isn't on screen yet: it opens read-only (openSheet).
    if (this.opening === id) this.watching = lease;
    if (open?.meta.id !== id || open.status === 'elsewhere') return;
    this.watching = lease;
    open.status = 'readonly';
    this.waiting.clear();
    this.sayReadOnly(lease, taken ? this.t.syncTakenOn : this.t.syncReadOnlyLine);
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
    // Opened without an answer from the service: whether this is the copy the other devices have isn't known.
    if (mark === 'synced' && this.sync.unchecked === open.meta.id) return 'offline';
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

  /** Whether this character is open and stays so: not while it is being left. */
  isOpen(id: string): boolean {
    return this.closing === 0 && this.current?.meta.id === id;
  }

  /** Leaves the open character, after the last action on it is saved. */
  async close(): Promise<void> {
    this.closing++;
    try {
      await this.closeNow();
    } finally {
      this.closing--;
    }
  }

  private async closeNow(): Promise<void> {
    // An opening still waiting for the sync is given up.
    this.turn++;
    const left = this.current?.meta.id ?? this.opening;
    this.opening = null;
    this.reading = null;
    await this.running;
    this.client.close();
    this.tabLock.free();
    // The last changes go out before the lease (release() waits for this round). Nothing was open: nothing to send,
    // and a round on its way would only hold up the next opening.
    if (this.current) void this.sync.now(true);
    if (left !== null) this.sync.release(left);
    this.watching = null;
    this.current = null;
    this.clearNotes();
  }
}
