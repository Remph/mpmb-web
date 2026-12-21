// A campaign's Lager as the open page keeps it: read from the sync service, asked again every few seconds
// while someone looks at it, and changed by small ops. Which campaign follows the open character's setting; a
// character without one (and the game master's area) gets the player's first campaign, as the service picks it.
// A change shows at once (applyOps) and is replaced by the service's answer; one that doesn't get through is
// dropped again at the next read, and the panel says so.
//
// The Lager needs the player's sync code (the token), but not auto sync: it is the group's, not a try-out on one
// device, so it talks to the service even while this device's auto sync is off.
import { CAP_REACHED, SyncOffline, SyncRefused, type SyncApi } from '../sync/api.ts';
import { applyOps, isLager, withRarities, type Lager, type Op } from './lager.ts';

const DEFAULT_POLL_MS = 5_000;

/** The wait between two reads: `setting` in milliseconds, or the normal pace when it is missing or no positive number. */
export function pollMs(setting: string | undefined): number {
  const ms = Number(setting);
  return ms > 0 && Number.isFinite(ms) ? ms : DEFAULT_POLL_MS;
}

/**
 * How often an open Lager asks for changes: a change shows on the other devices within about this long. The browser
 * tests' build sets `VITE_LAGER_POLL_MS` (playwright.config.ts), so they don't sit out the wait. Never set for the site.
 */
export const LAGER_POLL_MS = pollMs(import.meta.env.VITE_LAGER_POLL_MS as string | undefined);

/**
 * off: no sync code on this device. none: the open character plays in no campaign, so there is no Lager. outside:
 * the service says the player isn't in that campaign (taken out of it, or in no campaign yet). offline: no answer
 * (shows the last copy, read only).
 */
export type LagerStatus = 'off' | 'none' | 'outside' | 'loading' | 'ready' | 'offline' | 'error';

/** Whose Lager: a campaign's id, 'none' for no campaign, or null for the player's first one (the service picks). */
export type LagerCampaign = number | 'none' | null;

export class LagerStore {
  lager: Lager | null = $state(null);
  status: LagerStatus = $state('loading');
  /** Changes on their way to the service. */
  sending = $state(0);
  /** The last change didn't reach the service (it was dropped again): the panel says so until the next one does. */
  failed = $state(false);
  /**
   * When the service last confirmed this device's changes with none still on their way (ms since 1970), or null
   * before the first one: the panel's "Synced" line, so a player can see their change arrived.
   */
  sentAt: number | null = $state(null);
  /** An import is reading the Lager before it sends: a second one waits for it (it would double the list). */
  importing = $state(false);

  /** The places that want fresh numbers (the open panel, the Inventory tab's line). */
  private watchers = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Changes go out one after the other, in the order the player made them. */
  private queue: Promise<void> = Promise.resolve();
  /** The Lager as the service last sent it, without changes still on their way. */
  private confirmed: Lager | null = null;
  /** Changes made so far: a read that started before the newest one may answer with the Lager from before it. */
  private changes = 0;
  /** The campaign the Lager above belongs to: another one starts over (its version means nothing for this one). */
  private shown: LagerCampaign = null;

  constructor(
    private readonly api: SyncApi,
    /** The player's name, or null without a sync code. */
    private readonly player: () => string | null,
    private readonly clock: () => number = Date.now,
    /** Which campaign's Lager to show (the open character's). */
    private readonly campaign: () => LagerCampaign = () => null,
  ) {}

  /** The campaign the Lager shows now. */
  get of(): LagerCampaign {
    return this.campaign();
  }

  get on(): boolean {
    return this.player() !== null;
  }

  /** Whether this copy of the app has a sync service, which keeps the Lager, at all. */
  get available(): boolean {
    return this.api.available;
  }

  /** Reads the Lager, or only learns that it hasn't changed. */
  async refresh(): Promise<void> {
    if (!this.on) {
      this.status = 'off';
      return;
    }
    const campaign = this.campaign();
    if (campaign !== this.shown) this.startOver(campaign);
    if (campaign === 'none') {
      this.status = 'none';
      return;
    }
    // A change on its way answers with the newest Lager anyway; a read now could show the state before it.
    if (this.sending) return;
    const changes = this.changes;
    try {
      const answer = await this.api.lager(this.lager?.version ?? null, campaign);
      // A change made meanwhile may have been answered already: this older read would undo it on screen until the
      // next one, and a player who sees their "+1" vanish taps it again. The next read brings the news anyway.
      // Another campaign chosen meanwhile: this answer is the old one's.
      if (this.sending || this.changes !== changes || this.shown !== campaign) return;
      if (isLager(answer)) {
        this.confirmed = withRarities(answer);
        this.lager = this.confirmed;
      }
      if (this.lager) this.status = 'ready';
    } catch (error) {
      // 403 on a Lager read means "not in this campaign": that lasts until the admin or the player changes something,
      // so "try again later" would send them round in circles.
      if (error instanceof SyncRefused && error.status === CAP_REACHED) this.status = 'outside';
      else this.status = error instanceof SyncOffline ? 'offline' : 'error';
    }
  }

  /** Keeps the Lager fresh while the caller looks at it; returns the function that stops that. */
  watch(): () => void {
    this.watchers += 1;
    if (this.watchers === 1) {
      void this.refresh();
      this.timer = setInterval(() => {
        // A tab in the background doesn't need fresh numbers; it reads again when it is shown.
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

  /** Sends changes; they show at once. Resolves false when they didn't reach the service (and were dropped). */
  change(ops: readonly Op[]): Promise<boolean> {
    const player = this.player();
    const campaign = this.shown;
    if (!this.lager || player === null || !ops.length || campaign === 'none') return Promise.resolve(false);
    this.lager = applyOps(this.lager, ops, player, this.clock());
    this.changes += 1;
    this.sending += 1;
    const before = this.queue;
    const sent = this.send(before, ops, campaign);
    this.queue = this.settle(sent);
    return sent;
  }

  /**
   * Puts a list file's ops into the Lager, only while it is empty: it reads first, so a list someone imported
   * meanwhile (or a second tap here while the first import reads) isn't added a second time. The service doesn't
   * guard this; two devices importing in the same second would still double it. Resolves true when it was sent.
   */
  async importList(ops: readonly Op[]): Promise<boolean> {
    if (this.importing) return false;
    this.importing = true;
    try {
      await this.refresh();
      if (this.status !== 'ready' || this.sending || !this.lager || this.lager.groups.length) return false;
      return await this.change(ops);
    } finally {
      this.importing = false;
    }
  }

  /** Sends once the changes before have gone out, to the campaign whose Lager they were made in. */
  private async send(before: Promise<void>, ops: readonly Op[], campaign: number | null): Promise<boolean> {
    await before;
    try {
      const answer = await this.post(ops, campaign);
      // The player moved on to another campaign's Lager meanwhile: the change went where it was made, the screen
      // stays on the new one.
      const here = this.shown === campaign;
      // Only the last change's answer: an earlier one would undo on screen what the player did since.
      if (isLager(answer) && here) this.confirmed = withRarities(answer);
      if (isLager(answer) && here && this.sending === 1) this.lager = this.confirmed;
      this.status = 'ready';
      this.failed = false;
      if (this.sending === 1) this.sentAt = this.clock();
      return true;
    } catch (error) {
      this.status = error instanceof SyncOffline ? 'offline' : 'error';
      this.failed = true;
      return false;
    } finally {
      this.sending -= 1;
    }
  }

  /**
   * One request, sent a second time when no answer came: the answer may be what got lost, and the request's id makes
   * the service apply it once either way, so a "+1" never counts twice.
   */
  private async post(ops: readonly Op[], campaign: number | null): Promise<unknown> {
    const request = crypto.randomUUID();
    try {
      return await this.api.changeLager(ops, request, campaign);
    } catch (error) {
      if (!(error instanceof SyncOffline)) throw error;
      return await this.api.changeLager(ops, request, campaign);
    }
  }

  /** Another campaign: nothing of the last one's Lager stays on screen. */
  private startOver(campaign: LagerCampaign): void {
    this.shown = campaign;
    this.lager = null;
    this.confirmed = null;
    this.sentAt = null;
    this.failed = false;
    this.status = 'loading';
  }

  /** After a change that didn't get through: back to the service's last copy, then ask for a newer one. */
  private async settle(sent: Promise<boolean>): Promise<void> {
    if ((await sent) || this.sending) return;
    this.lager = this.confirmed;
    await this.refresh();
  }
}
