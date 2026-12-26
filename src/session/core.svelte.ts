// The base of the session (session.svelte.ts): what the page shows (the list, its notes, the open character), the
// storage, the engine's worker, the locks and the sync, and the few steps every other layer needs: a note, a save.
import { mergeKinds } from '../engine/guided.ts';
import type { ChangeKind } from '../engine/guided.ts';
import type { Texts } from '../i18n.ts';
import { fill } from '../i18n.ts';
import { homebrew } from '../homebrew/switches.svelte.ts';
import { PopUpStack } from '../popups/popups.svelte.ts';
import { errorText, failureText } from '../session-texts.ts';
import { CharacterStore } from '../store/characters.ts';
import { keepFromNowOn } from '../store/keep.ts';
import { TabLock, browserLocks } from '../store/tab-lock.ts';
import type { Locks } from '../store/tab-lock.ts';
import { OPEN_PATIENCE_MS, Sync } from '../sync/sync.svelte.ts';
import type { Clash } from '../sync/sync.svelte.ts';
import { SyncApi } from '../sync/api.ts';
import type { Fetch, Lease } from '../sync/api.ts';
import { LagerStore } from '../lager/lager.svelte.ts';
import { NewsFeed } from '../news/feed.ts';
import { CampaignList } from '../sync/campaigns.svelte.ts';
import { OfferStore } from '../offers/offers.svelte.ts';
import { TurnStore } from '../turns/turns.svelte.ts';
import type { KeyValues } from '../sync/account.ts';
import type { CharacterMeta, StoredCharacter } from '../store/characters.ts';
import type { PointReason } from '../store/restore-points.ts';
import { EngineClient } from '../worker/client.ts';
import type { WorkerLike } from '../worker/client.ts';
import { newEngineWorker } from '../worker/start.ts';
import type { FieldViews } from '../worker/views.ts';
import type { Note, OpenCharacter } from './types.ts';

/**
 * Resolves when the work is over, also when it failed: what waits for it (leaving a character) goes
 * on. The work reports its own errors.
 */
export async function settled(work: Promise<void>): Promise<void> {
  try {
    await work;
  } catch {
    // Reported by the work itself.
  }
}

export abstract class SessionCore {
  readonly popUps = new PopUpStack();
  readonly client: EngineClient;
  characters: CharacterMeta[] = $state([]);
  /** Whether `characters` was read from the storage (or can't be): before that, an empty list says nothing. */
  listed = $state(false);
  notes: Note[] = $state([]);
  /** The character on screen, or null for the list. */
  current: OpenCharacter | null = $state(null);
  /** The storage could not be opened (e.g. a private window that forbids it). */
  storageError = $state('');
  /** The sheet menu's "Level up": the Build screen opens with the level-up question. */
  levelUpNext = $state(false);
  /**
   * With the guide for new players on: the parts of MPMB's Changes reminders the worker closed in the player's place
   * (hit points, skills …) since the Build screen last cleared them. The guide says them in one line under the step.
   */
  filled: ChangeKind[] = $state([]);
  protected store: CharacterStore | null = null;
  private nextNote = 1;
  /** Whether the open sheet changed since it was saved. */
  protected dirty = false;
  /**
   * The work on the one engine worker: an import batch, or the last action on the open sheet with its
   * saving. Leaving and opening a character wait for it, and a new import batch starts after it.
   */
  protected running: Promise<void> = Promise.resolve();
  /** Once nothing is in line any more, also of what came in line meanwhile. */
  protected async lineEnd(): Promise<void> {
    let line: Promise<void>;
    do {
      line = this.running;
      await settled(line);
    } while (line !== this.running);
  }

  /** Field values the play view set that the worker hasn't made yet, by field, with their change. */
  protected readonly waiting = new Map<string, { value: string | string[]; change: number }>();
  /**
   * The character being opened, from the tap until its sheet is on screen: the list marks its card, since the sync
   * may take a moment to say whether it is free and the newest.
   */
  opening: string | null = $state(null);
  /** The character whose copy an opening reads from the storage right now (the sync's round is no longer waited for). */
  protected reading: string | null = null;
  /** How long an opening waits for the sync service (ms). */
  protected readonly patience: number;
  /** This tab's hold on the open character, so another tab can't overwrite it. */
  protected readonly tabLock: TabLock;
  /** The sync with the player's other devices; off until the player types their code. */
  readonly sync: Sync;
  /** The open character's campaign's Lager: needs the sync code, read and changed at the same service. */
  readonly lager: LagerStore;
  /** The campaigns the player plays in or runs (the character's Campaign setting). */
  readonly campaigns: CampaignList;
  /** The hand-outs of the player's campaigns (the game master's offers and the players' answers). */
  readonly offers: OfferStore;
  /** "Your turn": this player's news, and the game master's fight sent to the players. */
  readonly turns: TurnStore;

  constructor(
    private readonly texts: () => Texts,
    /** Starts an engine worker: newEngineWorker in the app, a stand-in in tests. */
    protected readonly newWorker: () => WorkerLike = newEngineWorker,
    /** The browser's locks across tabs; a stand-in in tests. */
    locks: Locks | undefined = browserLocks(),
    /** The sync service and where the device's account is kept: stand-ins in tests. */
    syncWith: { fetcher?: Fetch; storage?: KeyValues | null; base?: string; patience?: number } = {},
  ) {
    this.patience = syncWith.patience ?? OPEN_PATIENCE_MS;
    this.tabLock = new TabLock(locks, (id) => this.lostToOtherTab(id));
    this.sync = new Sync(
      {
        store: () => this.store,
        open: () => {
          const open = this.current;
          // Its copy is being read into the engine: from here on a newer one mustn't slip in underneath.
          if (this.reading) return { id: this.reading, editing: true };
          if (!open) return null;
          return { id: open.meta.id, editing: !['readonly', 'elsewhere', 'error'].includes(open.status) };
        },
        changed: () => this.refresh(),
        replaced: (id) => this.showNewer(id),
        swap: (id, asked, put) => this.swapNewer(id, asked, put),
        removed: (id) => this.removedElsewhere(id),
        lost: (id, lease, taken) => this.lostToOtherDevice(id, lease, taken),
        note: (kind, text) => void this.note(kind, text),
        pick: (clash) => this.pickCopy(clash),
      },
      texts,
      syncWith.fetcher,
      syncWith.storage,
      syncWith.base,
    );
    const api = new SyncApi(() => this.sync.account?.token ?? null, syncWith.base, syncWith.fetcher);
    const player = () => this.sync.account?.player ?? null;
    const news = new NewsFeed(api);
    this.lager = new LagerStore(api, player, Date.now, () => this.current?.meta.campaign ?? null, {
      storage: syncWith.storage,
      news,
    });
    this.campaigns = new CampaignList(api, player, (whose, list) => homebrew.heard(whose, list));
    homebrew.follow({ player, character: () => this.current?.meta ?? null });
    this.offers = new OfferStore(api, player, syncWith.storage, undefined, news);
    this.turns = new TurnStore(api, player, news);
    this.client = new EngineClient(this.popUps, newWorker);
    this.client.onFields = () => {
      this.dirty = true;
      if (this.current) this.current.fields = this.shownFields();
    };
    this.client.onMenu = (menu) => {
      if (this.current) this.current.menu = menu;
    };
    this.client.onFilled = (kinds) => {
      this.filled = mergeKinds(this.filled, kinds);
    };
    this.popUps.linkQuestion = () => ({
      title: this.t.linkTitle,
      message: this.t.linkMessage,
      open: this.t.openLink,
      cancel: this.t.cancel,
    });
  }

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

  protected get t(): Texts {
    return this.texts();
  }

  /**
   * Opens the storage and lists the characters. The page shows at once, so a restore can come before the storage
   * is open: it waits for `started`, and so do an import and a new character (a restore right after the page
   * opened found no storage and saved nothing).
   */
  start(): Promise<void> {
    this.started = this.openStore();
    return this.started;
  }

  /** What `start` is doing; done (also when it failed) before saving or listing is any use. */
  protected started: Promise<void> = Promise.resolve();

  private async openStore(): Promise<void> {
    try {
      let waiting: number | undefined;
      this.store = await CharacterStore.open(indexedDB, undefined, {
        blocked: () => {
          waiting = this.note('info', this.t.dbBlocked, undefined, { keep: true });
        },
        replaced: () => this.replacedByNewerTab(),
      });
      if (waiting) this.notes = this.notes.filter((n) => n.id !== waiting);
      await this.refresh();
      this.sync.start();
      this.lager.resume();
    } catch (err) {
      this.storageError = errorText(err);
    } finally {
      this.listed = true;
    }
  }

  /**
   * A tab of a newer release upgraded the database: this tab closed it so the upgrade could go on, and
   * can't save any more. The open character stops taking changes; a reload loads the new release.
   */
  private replacedByNewerTab(): void {
    this.store = null;
    this.sync.stop();
    if (this.current) this.current.status = 'elsewhere';
    this.note('error', this.t.dbReplaced, undefined, {
      keep: true,
      action: { label: this.t.reload, run: () => location.reload() },
    });
  }

  protected async refresh(): Promise<void> {
    this.characters = (await this.store?.list()) ?? [];
  }

  protected note(
    kind: Note['kind'],
    text: string,
    replacing?: number,
    extra: Pick<Note, 'action' | 'keep'> = {},
  ): number {
    const id = replacing ?? this.nextNote++;
    const note = { id, kind, text, ...extra };
    this.notes = replacing ? this.notes.map((n) => (n.id === id ? note : n)) : [...this.notes, note];
    return id;
  }

  /** Clears the notes of finished work; an import still running keeps its line, and so does a kept one. */
  clearNotes(): void {
    this.notes = this.notes.filter((n) => n.kind === 'busy' || n.keep);
  }

  /**
   * An error nothing else caught (a crash in a part of the page outside the session): shown as a note,
   * so it isn't lost in the browser's console.
   */
  reportError(err: unknown): void {
    this.note('error', fill(this.t.unexpectedError, { reason: errorText(err) }));
  }

  protected explain(err: unknown): string {
    return failureText(err, this.t);
  }

  protected async save(...characters: StoredCharacter[]): Promise<void> {
    if (!this.store) throw new Error(this.storageError || 'no storage');
    await this.store.put(...characters);
    this.sync.changed();
    keepFromNowOn();
  }

  // What the browser's locks and the sync report about the open character, and the fields to show: the layers above
  // answer these.
  protected abstract shownFields(): FieldViews;
  protected abstract showNewer(id: string): Promise<void>;
  protected abstract removedElsewhere(id: string): void;
  protected abstract swapNewer(id: string, asked: boolean, put: () => Promise<boolean>): Promise<boolean>;
  protected abstract lostToOtherDevice(id: string, lease: Lease, taken: boolean): void;
  protected abstract lostToOtherTab(id: string): void;
  protected abstract pickCopy(clash: Clash): Promise<'here' | 'there' | 'later'>;
}
