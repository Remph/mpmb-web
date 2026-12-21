// The hand-outs of the player's campaigns as this page keeps them: read from the sync service every few seconds
// while the page is shown and the player has a sync code, since an offer can come at any moment of the session and
// should pop up on every device at the table. Like the Lager, it needs the code but not auto sync.
import { LAGER_POLL_MS } from '../lager/lager.svelte.ts';
import { SyncOffline, type OfferDecision, type SyncApi } from '../sync/api.ts';
import type { KeyValues } from '../sync/account.ts';
import { running, stepKey } from './offers.ts';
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
  /** Offers seen while they still ran, so this device shows how they ended. */
  followed: number[] = $state([]);
  /** The offer whose answers the game master asked to see (from the loot pile), or null. */
  opened: number | null = $state(null);
  /** The won item already in a sheet whose "taken" hasn't reached the service, if any (kept in localStorage too). */
  pending: TakenOnSheet | null = $state(null);

  private watchers = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Changes made so far: a read that started before one may answer with the offer from before it. */
  private changes = 0;
  /** The player the list belongs to: another player signing in on this device starts with none. */
  private of: string | null = null;

  constructor(
    private readonly api: SyncApi,
    /** The player's name, or null without a sync code. */
    readonly player: () => string | null,
    private readonly storage: KeyValues | null = browserStorage(),
  ) {
    this.pending = this.readTaken();
  }

  private readTaken(): TakenOnSheet | null {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(PENDING_KEY) ?? 'null');
      return isTaken(value) ? value : null;
    } catch {
      return null;
    }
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

  async refresh(): Promise<void> {
    const player = this.player();
    if (player === null) {
      this.list = [];
      this.status = 'off';
      return;
    }
    if (player !== this.of) {
      this.list = [];
      this.closed = [];
      this.followed = [];
    }
    this.of = player;
    if (this.status === 'off') this.status = 'loading';
    const changes = this.changes;
    try {
      const list = await this.api.offers();
      // A change answered meanwhile already put the newer offer in; this read may be from before it.
      if (this.changes !== changes || this.player() !== player) return;
      this.put(list);
      this.status = 'ready';
    } catch (error) {
      this.status = error instanceof SyncOffline ? 'offline' : 'error';
    }
  }

  private put(list: Offer[]): void {
    this.list = list;
    const now = list.filter(running).map((offer) => offer.id);
    const fresh = now.filter((id) => !this.followed.includes(id));
    if (fresh.length) this.followed = [...this.followed, ...fresh];
  }

  /** Keeps the list fresh while the caller is shown; returns the function that stops that. */
  watch(): () => void {
    this.watchers += 1;
    if (this.watchers === 1) {
      void this.refresh();
      this.timer = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') void this.refresh();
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

  /** Closes the window of an offer's current step; it comes back when the offer moves on. */
  close(offer: Offer): void {
    const key = stepKey(offer);
    if (!this.closed.includes(key)) this.closed = [...this.closed, key];
    if (this.opened === offer.id) this.opened = null;
  }

  /** Sends one change; the offer it answers with replaces the old one. Null when it didn't get through. */
  private async act(send: () => Promise<Offer>): Promise<Offer | null> {
    if (this.busy) return null;
    this.busy = true;
    this.failed = null;
    this.changes += 1;
    try {
      const offer = await send();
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

  make(item: Parameters<SyncApi['offer']>[0]): Promise<Offer | null> {
    return this.act(() => this.api.offer(item));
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
  async taken(entry: TakenOnSheet): Promise<Offer | null> {
    const offer = await this.act(() => this.api.takeOffer(entry.offer, entry.place, entry.name));
    // Refused because it was taken already (an answer lost on the way): done as well.
    if (offer || this.find(entry.offer)?.state === 'taken') this.forgetTaken();
    return offer;
  }

  /** Notes that a won item went into a sheet, before the service is told. */
  noteTaken(entry: TakenOnSheet): void {
    try {
      this.storage?.setItem(PENDING_KEY, JSON.stringify(entry));
    } catch {
      // A full or blocked storage: the note lives as long as the page does.
    }
    this.pending = entry;
  }

  private forgetTaken(): void {
    try {
      this.storage?.removeItem(PENDING_KEY);
    } catch {
      // Nothing to do.
    }
    this.pending = null;
  }
}
