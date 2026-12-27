// A campaign's Lager as the open page keeps it: read from the sync service, asked again every few seconds
// while someone looks at it, and changed by small ops. Which campaign follows the open character's setting; a
// character without one gets the player's first campaign, as the service picks it. The game master's fight pins its own.
// A change shows at once (applyOps) and is replaced by the service's answer. Without an answer it stays on screen and
// goes out again until it arrives (unsent.ts keeps it over a reload), so a bad line never locks the Lager or loses a
// tap. Only what must not happen twice at the table (Take, Store) is asked with a yes or no: ask().
//
// The Lager needs the player's sync code (the token), but not auto sync: it is the group's, not a try-out on one
// device, so it talks to the service even while this device's auto sync is off.
import type { KeyValues } from '../sync/account.ts';
import { NewsFeed } from '../news/feed.ts';
import { CAP_REACHED, SIGNED_OUT, SyncOffline, SyncRefused, type SyncApi } from '../sync/api.ts';
import {
  applyOps,
  inRequests,
  isLager,
  LAGER_LIMITS,
  noteBytes,
  NOTES_FULL,
  withRarities,
  type Lager,
  type Op,
} from './lager.ts';
import { canGrow, dropUnsent, keepUnsent, loadUnsent, type Unsent } from './unsent.ts';

/** After a second try without an answer: the wait before the next one, doubled each time up to RETRY_MAX_MS. */
const RETRY_MS = 3_000;
const RETRY_MAX_MS = 30_000;
/** So many reads in a row without an answer are a bad line; a single one is nothing to bother the player with. */
const WEAK_AFTER = 2;
/** How often something that needs an answer now (ask) is tried before it is taken back. */
const ASK_TRIES = 2;
/** Taps wait in one request up to this many ops: it stays a small one. */
const JOIN_OPS = 20;

/**
 * off: no sync code on this device. none: the open character plays in no campaign, so there is no Lager. outside:
 * the service says the player isn't in that campaign (taken out of it, or in no campaign yet). offline: no answer yet
 * and no copy to show. ready also on a bad line, with the last copy (`weak`).
 */
export type LagerStatus = 'off' | 'none' | 'outside' | 'loading' | 'ready' | 'offline' | 'error';

/** Whose Lager: a campaign's id, 'none' for no campaign, or null for the player's first one (the service picks). */
export type LagerCampaign = number | 'none' | null;

/** A change on its way. */
interface Waiting extends Unsent {
  /** Sent at least once: what it holds is settled, later taps go into the next one. */
  tried: boolean;
  /** For ask(): how many tries without an answer are left; null for a change that waits as long as it takes. */
  tries: number | null;
  /** Told whether the service took it. */
  done: ((ok: boolean) => void)[];
}

function browserStorage(): KeyValues | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export class LagerStore {
  lager: Lager | null = $state(null);
  status: LagerStatus = $state('loading');
  /** Several requests in a row got no answer: what shows may be out of date, and changes take a while to arrive. */
  weak = $state(false);
  /**
   * The last change was dropped again: no answer to something that needed one (it may have arrived all the same), or
   * the service refused it (`full`: the Lager has no room for more notes). Stays until the player's next change, so
   * another one arriving doesn't hide it.
   */
  failed: 'offline' | 'refused' | 'full' | null = $state(null);
  /**
   * When the service last confirmed this device's changes with none still on their way (ms since 1970), or null
   * before the first one: the panel's "Synced" line, so a player can see their change arrived.
   */
  sentAt: number | null = $state(null);
  /** An import is reading the Lager before it sends: a second one waits for it (it would double the list). */
  importing = $state(false);

  /** Changes on their way to the service, in the order the player made them; the first one is sent, then the next. */
  private queue: Waiting[] = $state.raw([]);
  /** The player the queue belongs to. */
  private queueOf: string | null = null;
  /** The sending on its way, or null while nothing is sent. */
  private pumping: Promise<void> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  /** Tries in a row that got no answer. */
  private lost = 0;

  /** Reads on their way: the clock doesn't start another one behind them. */
  private reading = 0;
  /** Reads in a row that got no answer. */
  private missed = 0;
  /** Answers so far: a read from before the newest one says nothing about the line now. */
  private answers = 0;
  /** The Lager as the service last sent it, without changes still on their way. */
  private confirmed: Lager | null = null;
  /** Changes made so far: a read that started before the newest one may answer with the Lager from before it. */
  private changes = 0;
  /** The campaign the Lager above belongs to: another one starts over (its version means nothing for this one). */
  private shown: LagerCampaign = null;
  /** Where the page says whose Lager it means (pin), the newest last; none while the open character says it. */
  private pins: readonly { campaign: LagerCampaign }[] = $state.raw([]);
  private readonly storage: KeyValues | null;
  private readonly retryMs: number;
  private readonly news: NewsFeed;

  constructor(
    private readonly api: SyncApi,
    /** The player's name, or null without a sync code. */
    private readonly player: () => string | null,
    private readonly clock: () => number = Date.now,
    /** Which campaign's Lager to show (the open character's). */
    private readonly characters: () => LagerCampaign = () => null,
    {
      storage = browserStorage(),
      retryMs = RETRY_MS,
      news = new NewsFeed(api),
    }: { storage?: KeyValues | null; retryMs?: number; news?: NewsFeed } = {},
  ) {
    this.storage = storage;
    this.retryMs = retryMs;
    this.news = news;
    if (typeof window === 'undefined') return;
    // Back on the net or back in front of the player: no need to sit out the wait.
    window.addEventListener('online', () => this.sendNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.sendNow();
    });
  }

  /** The campaign the Lager shows now. */
  get of(): LagerCampaign {
    const pinned = this.pins.at(-1);
    return pinned ? pinned.campaign : this.characters();
  }

  /**
   * Shows this campaign's Lager whatever the open character plays in, until the function returned is called: the game
   * master's fight has a campaign of its own. Several loot piles can stand on one page, each with its pin: one that goes
   * leaves the others theirs.
   */
  pin(campaign: LagerCampaign): () => void {
    const pin = { campaign };
    this.pins = [...this.pins, pin];
    return () => {
      this.pins = this.pins.filter((other) => other !== pin);
    };
  }

  get on(): boolean {
    return this.player() !== null;
  }

  /** Whether this copy of the app has a sync service, which keeps the Lager, at all. */
  get available(): boolean {
    return this.api.available;
  }

  /** Requests with changes on their way to the service. */
  get sending(): number {
    return this.queue.length;
  }

  /** The player's changes that wait for the service. */
  get unsent(): number {
    return this.queue.filter((entry) => entry.tries === null).reduce((sum, entry) => sum + entry.count, 0);
  }

  /** Something waits for the service's yes or no (ask). */
  get asking(): boolean {
    return this.queue.some((entry) => entry.tries !== null);
  }

  /** The changes a page before this one couldn't send go out now. Also when another player signs in. */
  resume(): void {
    const player = this.player();
    if (player === this.queueOf) return;
    this.queueOf = player;
    const left = this.queue;
    this.queue =
      player === null
        ? []
        : loadUnsent(this.storage, player, this.clock()).map((entry) => ({
            ...entry,
            tried: true,
            tries: null,
            done: [],
          }));
    left.forEach((entry) => entry.done.forEach((tell) => tell(false)));
    this.sendNow();
  }

  /**
   * Reads the Lager, or only learns that it hasn't changed. True when what shows is what the service has now.
   * `byClock` asks for the version first, in the one question the page asks every few seconds.
   */
  async refresh(byClock = false): Promise<boolean> {
    this.resume();
    if (!this.on) {
      this.status = 'off';
      return false;
    }
    const campaign = this.of;
    if (campaign !== this.shown) this.startOver(campaign);
    if (campaign === 'none') {
      this.status = 'none';
      return false;
    }
    // A change on its way answers with the newest Lager anyway; a read now could show the state before it, or count it
    // a second time on screen when only its answer got lost.
    if (this.queue.some((entry) => entry.campaign === campaign)) {
      this.sendNow();
      return false;
    }
    const changes = this.changes;
    const answers = this.answers;
    this.reading += 1;
    try {
      const version = this.confirmed?.version ?? null;
      const same = byClock && version !== null && (await this.stillAt(version, campaign));
      const answer = same ? null : await this.api.lager(version, campaign);
      this.answered();
      // A change made meanwhile may have been answered already: this older read would undo it on screen until the
      // next one, and a player who sees their "+1" vanish taps it again. The next read brings the news anyway.
      // Another campaign chosen meanwhile: this answer is the old one's.
      if (this.changes !== changes || this.shown !== campaign) return false;
      if (isLager(answer)) {
        this.confirmed = withRarities(answer);
        this.show();
      }
      if (this.lager) this.status = 'ready';
      return true;
    } catch (error) {
      if (this.shown !== campaign) return false;
      if (error instanceof SyncOffline) {
        // Asked before the newest answer came: the line has been fine since.
        if (this.answers !== answers) return false;
        this.missed += 1;
        if (this.missed >= WEAK_AFTER) this.weak = true;
        if (!this.lager) this.status = 'offline';
      } else {
        // 403 on a Lager read means "not in this campaign": that lasts until the admin or the player changes something,
        // so "try again later" would send them round in circles.
        this.status = error instanceof SyncRefused && error.status === CAP_REACHED ? 'outside' : 'error';
      }
      return false;
    } finally {
      this.reading -= 1;
    }
  }

  /** Whether the service's Lager is still at this version. Throws when no answer came. */
  private async stillAt(version: number, campaign: number | null): Promise<boolean> {
    try {
      return (await this.news.read(campaign)).lager === version;
    } catch (error) {
      if (error instanceof SyncOffline) throw error;
      // Refused, for a reason that may have nothing to do with the Lager: reading the Lager itself tells.
      return false;
    }
  }

  /** The clock's read: not behind one still waiting for its answer, or they pile up on a bad line. */
  look(): void {
    if (!this.reading) void this.refresh(true);
  }

  /** Keeps the Lager fresh while the caller looks at it; returns the function that stops that. */
  watch(): () => void {
    return this.news.watch(this);
  }

  /**
   * Makes changes: they show at once and go out until the service has them. Resolves true once it does, false when it
   * refused them (they are dropped then).
   */
  change(ops: readonly Op[]): Promise<boolean> {
    return this.add(ops, null);
  }

  /**
   * Makes a change that other things depend on (an item goes into a sheet only if the Lager lets it go): without an
   * answer it is taken back after two tries, and this resolves false. The service may have it all the same.
   * With `campaign` it is meant for that one's Lager, and not asked at all while another one's shows.
   */
  ask(ops: readonly Op[], campaign: LagerCampaign = this.shown): Promise<boolean> {
    return campaign === this.shown ? this.add(ops, ASK_TRIES) : Promise.resolve(false);
  }

  private add(ops: readonly Op[], tries: number | null): Promise<boolean> {
    this.resume();
    const player = this.player();
    const campaign = this.shown;
    if (!this.lager || player === null || !ops.length || campaign === 'none') return Promise.resolve(false);
    this.changes += 1;
    this.failed = null;
    return new Promise((resolve) => {
      const last = this.queue.at(-1);
      const joins =
        tries === null &&
        last?.tries === null &&
        !last.tried &&
        last.campaign === campaign &&
        last.ops.length + ops.length <= JOIN_OPS &&
        canGrow(this.storage, last.request);
      const entry: Waiting = joins
        ? { ...last, ops: [...last.ops, ...ops], count: last.count + 1, done: [...last.done, resolve] }
        : {
            request: crypto.randomUUID(),
            player,
            campaign,
            ops: [...ops],
            count: 1,
            at: this.clock(),
            tried: false,
            tries,
            done: [resolve],
          };
      this.queue = [...(joins ? this.queue.slice(0, -1) : this.queue), entry];
      if (tries === null) keepUnsent(this.storage, entry);
      this.show();
      // A line that just lost two requests: the wait goes on, unless someone waits for the answer.
      if (!this.retry || tries !== null) this.sendNow();
    });
  }

  /**
   * Puts a list file's ops into the Lager, only while it is empty: it reads first, so a list someone imported
   * meanwhile (or a second tap here while the first import reads) isn't added a second time. The service doesn't
   * guard this; two devices importing in the same second would still double it. Resolves true when it was sent.
   *
   * A long list goes in several requests, all in line at once. Those are changes, not a question (ask): taken back
   * for want of an answer, the list would be there in part, and a Lager that isn't empty takes no import. For the same
   * reason one with too much in its notes isn't sent at all.
   */
  async importList(ops: readonly Op[]): Promise<boolean> {
    if (this.importing) return false;
    this.importing = true;
    try {
      if (!(await this.refresh()) || this.sending || !this.lager || this.lager.groups.length) return false;
      if (noteBytes(ops.filter((op) => op.op === 'add')) > LAGER_LIMITS.notes) {
        this.failed = 'full';
        return false;
      }
      const requests = inRequests(ops);
      if (requests.length <= 1) return await this.ask(ops);
      return (await Promise.all(requests.map((part) => this.change(part)))).every(Boolean);
    } finally {
      this.importing = false;
    }
  }

  /** Tries to send everything now; true when nothing waits any more. */
  async flush(): Promise<boolean> {
    this.resume();
    this.sendNow();
    await this.pumping;
    return !this.queue.length;
  }

  /** Sends what waits, one request after the other, unless that is running already. */
  private sendNow(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.pumping || !this.queue.length) return;
    this.pumping = this.pump().then((through) => {
      this.pumping = null;
      if (!this.queue.length || !this.on) return;
      // Got through and still something there: a change made in the moment between.
      if (through) this.sendNow();
      else if (!this.retry) this.later();
    });
  }

  private later(): void {
    this.retry = setTimeout(
      () => {
        this.retry = null;
        this.resume();
        this.sendNow();
      },
      Math.min(this.retryMs * 2 ** Math.max(0, this.lost - 2), RETRY_MAX_MS),
    );
  }

  /** Resolves false when it stopped for want of an answer. */
  private async pump(): Promise<boolean> {
    for (let next = this.queue[0]; next && next.player === this.player(); next = this.queue[0]) {
      const entry = { ...next, tried: true };
      this.queue = [entry, ...this.queue.slice(1)];
      try {
        const answer = await this.api.changeLager(entry.ops, entry.request, entry.campaign);
        this.answered();
        this.arrived(entry, answer);
      } catch (error) {
        if (error instanceof SyncOffline) {
          if (!this.unanswered()) return false;
        } else if (error instanceof SyncRefused && error.status === SIGNED_OUT) {
          // The code is gone from this device: kept, in case the same player signs in again. Nobody waits for that.
          this.lost += 1;
          const asked = this.queue.filter((waiting) => waiting.tries !== null);
          if (asked.length) {
            this.failed = 'refused';
            this.drop(asked);
          }
          return false;
        } else {
          this.failed = error instanceof SyncRefused && error.message === NOTES_FULL ? 'full' : 'refused';
          this.drop([entry]);
        }
      }
    }
    return !this.queue.length || this.queue[0]?.player === this.player();
  }

  /** The service has it, and answered with the Lager after it. */
  private arrived(entry: Waiting, answer: unknown): void {
    // The player moved on to another campaign's Lager meanwhile: the change went where it was made, the screen
    // stays on the new one.
    if (isLager(answer) && this.shown === entry.campaign) this.confirmed = withRarities(answer);
    if (this.confirmed && this.shown === entry.campaign) this.status = 'ready';
    this.remove([entry]);
    if (!this.queue.length) this.sentAt = this.clock();
    entry.done.forEach((tell) => tell(true));
  }

  /** No answer to a try. True when the next one goes out at once: after a first loss, or while someone waits. */
  private unanswered(): boolean {
    this.lost += 1;
    this.weak = true;
    if (!this.lager) this.status = 'offline';
    // Whatever got lost, those behind it wait for the same line.
    this.queue = this.queue.map((entry) => (entry.tries === null ? entry : { ...entry, tries: entry.tries - 1 }));
    const given = this.queue.filter((entry) => entry.tries === 0);
    if (given.length) {
      this.failed = 'offline';
      this.drop(given);
    }
    return this.lost === 1 || this.asking;
  }

  /** Takes changes back: off the screen, and the service's newest copy instead. */
  private drop(entries: readonly Waiting[]): void {
    this.remove(entries);
    entries.forEach((entry) => entry.done.forEach((tell) => tell(false)));
    void this.refresh();
  }

  private remove(entries: readonly Waiting[]): void {
    const gone = new Set(entries.map((entry) => entry.request));
    this.queue = this.queue.filter((entry) => !gone.has(entry.request));
    entries.filter((entry) => entry.tries === null).forEach((entry) => dropUnsent(this.storage, entry.request));
    this.show();
  }

  /** The service answered: the line is fine. */
  private answered(): void {
    this.answers += 1;
    this.missed = 0;
    this.lost = 0;
    this.weak = false;
  }

  /** The service's last copy with the changes still on their way. */
  private show(): void {
    this.lager = this.queue
      .filter((entry) => entry.campaign === this.shown)
      .reduce<Lager | null>(
        (lager, entry) => lager && applyOps(lager, entry.ops, entry.player, entry.at),
        this.confirmed,
      );
  }

  /** Another campaign: nothing of the last one's Lager stays on screen. */
  private startOver(campaign: LagerCampaign): void {
    this.shown = campaign;
    this.lager = null;
    this.confirmed = null;
    this.sentAt = null;
    this.failed = null;
    this.status = 'loading';
  }
}
