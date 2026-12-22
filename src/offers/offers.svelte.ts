// The hand-outs of the player's campaigns as this page keeps them: read from the sync service every few seconds
// while the page is shown and the player has a sync code, since an offer can come at any moment of the session and
// should pop up on every device at the table. Like the Lager, it needs the code but not auto sync.
import { LAGER_POLL_MS } from '../lager/lager.svelte.ts';
import { SyncOffline, type OfferDecision, type SyncApi } from '../sync/api.ts';
import type { KeyValues } from '../sync/account.ts';
import { REMIND_MS, running, stepKey } from './offers.ts';
import type { Offer } from './protocol.ts';

export type OffersStatus = 'off' | 'loading' | 'ready' | 'offline' | 'error';

/**
 * A won item already in a character's sheet whose "taken" hasn't reached the service yet. Kept in localStorage, so
 * trying again (after a reload too) only tells the service and doesn't put the item into the sheet a second time.
 */
export interface TakenOnSheet {
  offer: number;
  character: string;
  place: string;
  name: string;
}

const PENDING_KEY = 'mpmb-web.offer-taken';

function browserStorage(): KeyValues | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function isTaken(value: unknown): value is TakenOnSheet {
  const entry = value as TakenOnSheet | null;
  return (
    typeof entry?.offer === 'number' &&
    typeof entry.character === 'string' &&
    typeof entry.place === 'string' &&
    typeof entry.name === 'string'
  );
}

export class OfferStore {
  list: Offer[] = $state([]);
  status: OffersStatus = $state('off');
  /** A change is on its way: the windows' buttons wait for it. */
  busy = $state(false);
  /** The last change didn't get through: no answer, or the service said no (someone else was quicker). */
  failed: 'offline' | 'refused' | null = $state(null);
  /** Steps of offers closed with Later or Close (offers.ts stepKey). */
  closed: string[] = $state([]);
  /** Those of `closed` whose window couldn't say what the item does, as no character was open to read it in. */
  private unread: string[] = [];
  /** When each of `closed` was closed: those that still wait for the player come back in a while (`remindDue`). */
  private readonly closedAt = new Map<string, number>();
  /** Offers seen while they still ran, so this device shows how they ended. */
  followed: number[] = $state([]);
  /** The offer whose answers the game master asked to see (from the loot pile), or null. */
  opened: number | null = $state(null);
  /** The won items already in a sheet whose "taken" hasn't reached the service (kept in localStorage too). */
  pending: TakenOnSheet[] = $state([]);

  private watchers = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Changes made so far: a read that started before one may answer with the offer from before it. */
  private changes = 0;
  /** Reads on their way, and answers so far. On a bad line, reads overtake each other. */
  private reading = 0;
  private answers = 0;
  /** The request ids of offers made without an answer: tried again with the same id, the service makes no second one. */
  private readonly unanswered = new Map<string, string>();
  /** The player the list belongs to: another player signing in on this device starts with none. */
  private of: string | null = null;

  constructor(
    private readonly api: SyncApi,
    /** The player's name, or null without a sync code. */
    readonly player: () => string | null,
    private readonly storage: KeyValues | null = browserStorage(),
    private readonly clock: () => number = () => Date.now(),
  ) {
    this.pending = this.readTaken();
  }

  private readTaken(): TakenOnSheet[] {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(PENDING_KEY) ?? '[]');
      return Array.isArray(value) ? value.filter(isTaken) : [];
    } catch {
      return [];
    }
  }

  private keepTaken(pending: TakenOnSheet[]): void {
    this.pending = pending;
    try {
      if (pending.length) this.storage?.setItem(PENDING_KEY, JSON.stringify(pending));
      else this.storage?.removeItem(PENDING_KEY);
    } catch {
      // A full or blocked storage: the notes live as long as the page does.
    }
  }

  /** The note of a won item that is in a sheet already, while the service hasn't heard of it. */
  pendingFor(id: number): TakenOnSheet | undefined {
    return this.pending.find((entry) => entry.offer === id);
  }

  get on(): boolean {
    return this.player() !== null;
  }

  get available(): boolean {
    return this.api.available;
  }

  /** The offer with this id, when the list has it. */
  find(id: number): Offer | undefined {
    return this.list.find((offer) => offer.id === id);
  }

  /** Reads the hand-outs. True when the list is what the service has now. */
  async refresh(): Promise<boolean> {
    const player = this.player();
    if (player === null) {
      this.list = [];
      this.status = 'off';
      return false;
    }
    if (player !== this.of) {
      this.list = [];
      this.closed = [];
      this.unread = [];
      this.closedAt.clear();
      this.followed = [];
    }
    this.of = player;
    if (this.status === 'off') this.status = 'loading';
    const changes = this.changes;
    const answers = this.answers;
    this.reading += 1;
    try {
      const list = await this.api.offers();
      this.answers += 1;
      // A change answered meanwhile already put the newer offer in; this read may be from before it.
      if (this.changes !== changes || this.player() !== player) return false;
      this.put(list);
      this.status = 'ready';
      return true;
    } catch (error) {
      // Asked before the newest answer came: that one counts.
      if (this.answers === answers) this.status = error instanceof SyncOffline ? 'offline' : 'error';
      return false;
    } finally {
      this.reading -= 1;
    }
  }

  /** The clock's read: not behind one still waiting for its answer, or they pile up on a bad line. */
  look(): void {
    if (!this.reading) void this.refresh();
  }

  private put(list: Offer[]): void {
    this.list = list;
    const now = list.filter(running).map((offer) => offer.id);
    const fresh = now.filter((id) => !this.followed.includes(id));
    if (fresh.length) this.followed = [...this.followed, ...fresh];
    // The service has it after all (only its answer got lost): the note has done its work.
    const heard = (entry: TakenOnSheet) => list.some((offer) => offer.id === entry.offer && offer.state !== 'won');
    if (this.pending.some(heard)) this.keepTaken(this.pending.filter((entry) => !heard(entry)));
  }

  /** Keeps the list fresh while the caller is shown; returns the function that stops that. */
  watch(): () => void {
    this.watchers += 1;
    if (this.watchers === 1) {
      void this.refresh();
      this.timer = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') this.look();
      }, LAGER_POLL_MS);
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      this.watchers -= 1;
      if (this.watchers === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  /**
   * Closes the window of an offer's current step; it comes back when the offer moves on. An `unread` one, whose
   * window asked the player to open a character first, also comes back once they did (`reopenUnread`): the window
   * covers the page, so they have to close it to get to their characters. One that still waits for the player
   * comes back by itself in a while (`remindDue`).
   */
  close(offer: Offer, unread = false): void {
    const key = stepKey(offer);
    if (unread) this.unread.push(key);
    this.closedAt.set(key, this.clock());
    if (!this.closed.includes(key)) this.closed = [...this.closed, key];
    if (this.opened === offer.id) this.opened = null;
  }

  /**
   * Brings back the windows closed REMIND_MS ago or longer whose offer still waits for this player (`owed`). Asked now
   * and not when the window closed: they may have answered or rolled on another device since.
   */
  remindDue(owed: (offer: Offer) => boolean): void {
    const before = this.clock() - REMIND_MS;
    const due = this.list
      .filter((offer) => (this.closedAt.get(stepKey(offer)) ?? Infinity) <= before && owed(offer))
      .map(stepKey);
    if (!due.length) return;
    due.forEach((key) => this.closedAt.delete(key));
    this.closed = this.closed.filter((key) => !due.includes(key));
  }

  /** A character is open now: the windows closed to open it show again, once. */
  reopenUnread(): void {
    if (!this.unread.length) return;
    this.closed = this.closed.filter((key) => !this.unread.includes(key));
    this.unread = [];
  }

  /** Sends one change; the offer it answers with replaces the old one. Null when it didn't get through. */
  private async act(send: () => Promise<Offer>): Promise<Offer | null> {
    if (this.busy) return null;
    this.busy = true;
    this.failed = null;
    this.changes += 1;
    try {
      const offer = await send();
      // Again: a read that started while this one was on its way may have the offer from before it.
      this.changes += 1;
      const others = this.list.filter((entry) => entry.id !== offer.id);
      this.put([...others, offer].sort((a, b) => a.id - b.id));
      return offer;
    } catch (error) {
      this.failed = error instanceof SyncOffline ? 'offline' : 'refused';
      // Refused mostly means the offer moved on elsewhere (someone else answered, the game master decided): show that.
      void this.refresh();
      return null;
    } finally {
      this.busy = false;
    }
  }

  /** Offers an item. `key` names what is handed out (the loot row): trying again after a lost answer makes it once. */
  async make(item: Omit<Parameters<SyncApi['offer']>[0], 'request'>, key: string): Promise<Offer | null> {
    if (this.busy) return null;
    const request = this.unanswered.get(key) ?? crypto.randomUUID();
    this.unanswered.set(key, request);
    const offer = await this.act(() => this.api.offer({ ...item, request }));
    // Made or refused: only a request without an answer is still open.
    if (offer || this.failed !== 'offline') this.unanswered.delete(key);
    return offer;
  }

  answer(id: number, want: boolean): Promise<Offer | null> {
    return this.act(() => this.api.answerOffer(id, want));
  }

  roll(id: number): Promise<Offer | null> {
    return this.act(() => this.api.rollOffer(id));
  }

  decide(id: number, decision: OfferDecision): Promise<Offer | null> {
    return this.act(() => this.api.decideOffer(id, decision));
  }

  /** Tells the service a won item is in a character's sheet; forgets the note of it once the service has it. */
  taken(entry: TakenOnSheet): Promise<Offer | null> {
    return this.act(() => this.api.takeOffer(entry.offer, entry.place, entry.name));
  }

  /** Notes that a won item went into a sheet, before the service is told. */
  noteTaken(entry: TakenOnSheet): void {
    // Another tab may have noted one of its own since this page opened.
    const known = [...this.pending, ...this.readTaken().filter((other) => !this.pendingFor(other.offer))];
    this.keepTaken([...known.filter((other) => other.offer !== entry.offer), entry]);
  }
}
