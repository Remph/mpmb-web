// Sync between a player's devices (one code per player). The characters
// stay in this browser as before (IndexedDB, works offline); the sync sends each change to the service on
// sync.remph.de and brings the changes made on the player's other devices. plan.ts decides what a round does.
//
// When it talks to the service:
// - after a change, once nothing changed for PUSH_QUIET_MS, at the latest PUSH_LATEST_MS after the first change still
//   waiting, and never more often than every PUSH_PACE_MS (a character is half a megabyte; every tap saves it);
// - a full round (the service's list, then pushes and downloads) when the page opens, every FULL_ROUND_MS, when
//   the page comes back into view or the network comes back, and before a character opens;
// - while a character is open for changes, its lease every LEASE_RENEW_MS, so another device sees "open on …".
//
// With auto sync off (the player's switch, per device: trying things out on one device without the saves
// reaching the others), none of that: the device saves as before and talks to the service only when the player taps
// "Sync now". It holds no leases either, since it sends nothing by itself; copies that went apart meanwhile are a
// clash at the next "Sync now", answered by the player as ever.
import type { Texts } from '../i18n.ts';
import { fill } from '../i18n.ts';
import type { CharacterStore } from '../store/characters.ts';
import { ACCOUNT_KEY, readAccount, writeAccount } from './account.ts';
import type { Account, KeyValues } from './account.ts';
import {
  CAP_REACHED,
  NEWER_VERSION,
  NOT_FOUND,
  OPEN_ELSEWHERE,
  SIGNED_OUT,
  SyncApi,
  SyncOffline,
  SyncRefused,
  TOO_MANY_TRIES,
} from './api.ts';
import type { Campaign, Fetch, InvitePreview, Lease, ServerCharacter, SyncDevice } from './api.ts';
import { localMeta, packData, serverMeta, unpackData } from './pack.ts';
import { changedHere, landed, planSync, serverUpdated } from './plan.ts';
import type { SyncRecord, SyncStep } from './plan.ts';

/** Changes go out at most this often (the service's README asks for "every few seconds at most"). */
export const PUSH_PACE_MS = 5_000;
/**
 * A change waits until the sheet has been left alone this long: a fight's quick taps (hit points, a slot, a die)
 * go out as one push instead of one every few seconds.
 */
export const PUSH_QUIET_MS = 3_000;
/** While someone keeps tapping, the changes still go out this long after the first one that waits. */
export const PUSH_LATEST_MS = 30_000;
/** A full round this often while the page is open: the other devices' changes come in without a reload. */
const FULL_ROUND_MS = 60_000;
/** The service lets a lease lapse 2 minutes after its last renewal (server/sync.ts LEASE_MS). */
const LEASE_RENEW_MS = 45_000;
/** A lease the service didn't answer for is asked for again after this long. */
const LEASE_RETRY_MS = 10_000;
/** The player doesn't wait longer than this for the service when a character opens; the rest goes on behind it. */
export const OPEN_PATIENCE_MS = 3_000;

/**
 * The most unanswered saves remembered of a character (SyncRecord.sending): an evening without a connection tries again
 * and again. Past it the newest takes the last place: the oldest ones are more likely to have got through.
 */
const MOST_UNANSWERED = 200;

/**
 * What the start page and the top bar say. `synced`: nothing waiting; `waiting`: changes go out in a moment;
 * `syncing`: talking to the service; `offline`: it didn't answer, changes wait here; `manual`: auto sync is off,
 * nothing happens until the player taps "Sync now".
 */
export type SyncState = 'off' | 'synced' | 'waiting' | 'syncing' | 'offline' | 'manual';

/**
 * What "Sync now" does with a character changed here (auto sync off): `send` it, `keep` it on this device for now
 * (left out of the round: nothing goes out, nothing comes in), or `take` the synced copy (this one becomes a
 * restore point). Characters not named are sent.
 */
export type SyncChoice = 'send' | 'keep' | 'take';

/** A character changed here since the last sync, for "Sync now"; `known`: the service has a copy to take instead. */
export interface WaitingCharacter {
  id: string;
  name: string;
  updated: string;
  known: boolean;
}

/** A round the player asked for ("Sync now"); the only kind that runs with auto sync off. */
interface ByHand {
  choices: Readonly<Record<string, SyncChoice>>;
  /** Set when the round got through and every copy asked for (`take`) came in. */
  through?: boolean;
}

/** What the sync needs of the session around it. */
export interface SyncHost {
  store(): CharacterStore | null;
  /** The character on screen; `editing` when this device may change it (not read-only). */
  open(): { id: string; editing: boolean } | null;
  /** The sync changed characters in the store: the list reads them again. */
  changed(): Promise<void>;
  /** The open character (read-only here) has a newer copy in the store: show it. */
  replaced(id: string): Promise<void>;
  /**
   * A newer copy of the character open here for changes: takes the sheet out of the player's hands, has `put` write
   * the copy to the store (false when it didn't after all) and shows it. False without a try while the player is at
   * the sheet (typing, a window open, a change being saved), unless they `asked` for that copy.
   */
  swap(id: string, asked: boolean, put: () => Promise<boolean>): Promise<boolean>;
  /** The open character was deleted on another device. */
  removed(id: string): void;
  /**
   * Another device has the open character; this one shows it read-only from now. `taken`: it took it over;
   * otherwise it had it open all along, and this device only learnt so now (a late answer).
   */
  lost(id: string, lease: Lease, taken: boolean): void;
  note(kind: 'info' | 'error', text: string): void;
  /** Two copies of a character went apart: which one every device uses ('later': ask again next time). */
  pick(clash: Clash): Promise<'here' | 'there' | 'later'>;
}

/** What the player sees of a clash: the two copies, when each changed, and where the other one comes from. */
export interface Clash {
  id: string;
  name: string;
  /** When this device's copy changed (ISO). */
  here: string;
  /** When the service's copy changed on its device (ms), and that device. */
  there: number;
  device: string | null;
}

/** How signing in went; `full`: the code already has the most devices there can be (that many). */
export type SyncConnect = 'ok' | 'wrong' | 'wait' | 'offline' | { full: number };

/** An invite link opened: the player's new code (shown once) and campaigns, or why it didn't work. */
export type SyncJoin =
  { code: string; player: string; campaigns: Campaign[] } | 'used' | 'wait' | 'offline' | 'signedIn';

/** The cap the service named in a 403 (0 when it didn't say). */
const capOf = (err: SyncRefused): number => (typeof err.body.max === 'number' ? err.body.max : 0);

/** Whether an error is this status from the service. */
const refused = (err: unknown, status: number): err is SyncRefused =>
  err instanceof SyncRefused && err.status === status;

/** The promise's result, or null when it takes longer than `ms`. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The record once a copy goes out: noted before the request, since its answer may never come. */
const withSending = (record: SyncRecord | undefined, updated: string): SyncRecord => ({
  version: 0,
  pushed: '',
  ...record,
  sending: [...(record?.sending ?? []).slice(0, MOST_UNANSWERED - 1), updated],
});

/**
 * The record once the service refused that copy: it surely wasn't saved. Nothing left to know: no record.
 */
function withoutSending(record: SyncRecord | undefined, updated: string): SyncRecord | null {
  if (!record) return null;
  const { sending = [], ...rest } = record;
  const left = sending.filter((sent) => sent !== updated);
  if (left.length) return { ...rest, sending: left };
  return rest.version > 0 || rest.deleted ? rest : null;
}

/** Runs `work` on each item in turn, never two at once (each step may depend on the store as the last left it). */
async function inTurn<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  return items.reduce<Promise<R[]>>(async (before, item) => [...(await before), await work(item)], Promise.resolve([]));
}

/** The character this device holds, or asks to hold. */
interface Held {
  id: string;
  timer: ReturnType<typeof setInterval>;
  /** Asks again soon after a request without an answer. */
  retry: ReturnType<typeof setTimeout> | null;
  /** Whether the service said yes (or doesn't know the character yet, so nobody else can have it). */
  granted: boolean;
}

/** How opening a character went at the service. */
export type Hold = { held: true } | { held: false; lease: Lease } | { held: false; offline: true };

export class Sync {
  account: Account | null = $state(null);
  state: SyncState = $state('off');
  /** The service's list as last read, by id: the start page's "open on …" marks. */
  server: Record<string, ServerCharacter> = $state({});
  /** This browser's sync records, by id: which characters have changes not sent yet. */
  records: Record<string, SyncRecord> = $state({});
  devices: SyncDevice[] = $state([]);
  /** When the service last answered (ms since 1970). */
  lastContact: number | null = $state(null);
  /**
   * The character opened here without knowing whether the service has a newer copy (no answer in time), until a round
   * with its lease in hand found out. Such a copy may still be replaced, or clash, while it is open.
   */
  unchecked: string | null = $state(null);

  private readonly api: SyncApi;
  /** The round running (one at a time: two at once would send the same change twice). */
  private running: Promise<void> = Promise.resolve();
  /** The round waiting for the running one, if any: another one asked for meanwhile joins it. */
  private next: { full: boolean; done: Promise<void> } | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPush = 0;
  /** When the oldest change not pushed yet was made (ms since 1970), or null with nothing waiting. */
  private waitingSince: number | null = null;
  /** Characters a 409 showed newer at the service: the next full round deals with them. */
  private fullSoon = false;
  /** The character this device holds a lease on, and the timer that renews it. */
  private held: Held | null = null;
  /** The last lease request, done once it was answered or given up: letting go waits for it. */
  private asking: Promise<unknown> = Promise.resolve();
  /** The character this device means to hold, set as soon as hold() starts (before the service answers). */
  private wanted: string | null = null;
  /** Clashes the player put off ("Not now"): left alone until the page loads again. */
  private readonly postponed = new Set<string>();
  /** Characters the service turned away at the cap: said once per page load, not at every round. */
  private readonly capped = new Set<string>();
  private roundTimer: ReturnType<typeof setInterval> | null = null;
  /** Between start() and stop(), also while auto sync is off and no rounds run. */
  private started = false;
  /** The round running is one the player asked for: a push refused because it's open elsewhere says so. */
  private byHand = false;

  constructor(
    private readonly host: SyncHost,
    private readonly texts: () => Texts,
    fetcher?: Fetch,
    private readonly storage?: KeyValues | null,
    base?: string,
  ) {
    this.api = new SyncApi(() => this.account?.token ?? null, base, fetcher);
    // Without a service (a build without VITE_SYNC_URL) a code stored earlier stays stored but unused: no round
    // could reach anything, and the start page says sync isn't set up instead.
    this.account = this.api.available ? readAccount(storage) : null;
    // With an account the page starts with a round (start()), unless auto sync is off.
    this.state = !this.account ? 'off' : this.account.auto ? 'syncing' : 'manual';
    // The switch turned in another tab of this browser: follow it, or a tab left open would go on sending the
    // try-outs (both tabs share the characters) after the player turned auto sync off.
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (event.key === null || event.key === ACCOUNT_KEY) this.followStoredAccount();
      });
    }
  }

  get on(): boolean {
    return this.account !== null;
  }

  /** Whether this copy of the app has a sync service at all; without one the start page offers no code. */
  get available(): boolean {
    return this.api.available;
  }

  /** Whether this device syncs by itself (true without an account: nothing to switch off). */
  get auto(): boolean {
    return this.account?.auto !== false;
  }

  /** When this device last finished a sync (ms), as remembered across visits; null before the first. */
  get lastSync(): number | null {
    return this.lastContact ?? this.account?.lastSync ?? null;
  }

  /** Whether a character has changes this browser hasn't sent yet (null without sync). */
  mark(meta: { id: string; updated: string }): 'synced' | 'waiting' | null {
    if (!this.account) return null;
    return changedHere(meta, this.records[meta.id]) ? 'waiting' : 'synced';
  }

  /** Another device that has the character open, from the service's last list. */
  heldElsewhere(id: string): Lease | null {
    // Auto sync off: the list is only as new as the last "Sync now", and leases last two minutes; an old "open on …"
    // would stay on the card (and block deleting) until the next one.
    if (!this.auto) return null;
    const lease = this.server[id]?.lease ?? null;
    return lease && lease.deviceId !== this.account?.device ? lease : null;
  }

  /**
   * Starts the regular rounds (the page is open), plus one when the page comes back into view (the iPad back from
   * another app) or the network comes back; stop() ends them.
   */
  start(): void {
    this.stop();
    this.started = true;
    if (!this.auto) {
      void this.loadRecords();
      return;
    }
    this.roundTimer = setInterval(() => void this.round(true), FULL_ROUND_MS);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.wake);
      document.addEventListener('visibilitychange', this.wake);
    }
    void this.loadRecords();
    void this.round(true);
  }

  stop(): void {
    this.started = false;
    this.stopRounds();
  }

  private stopRounds(): void {
    if (this.roundTimer) clearInterval(this.roundTimer);
    this.roundTimer = null;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    this.waitingSince = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.wake);
      document.removeEventListener('visibilitychange', this.wake);
    }
  }

  private readonly wake = (): void => {
    if (document.visibilityState === 'visible') void this.round(true);
  };

  /** A character changed in the store: send it once the sheet is quiet for a moment (see PUSH_QUIET_MS). */
  changed(): void {
    if (!this.account) return;
    void this.loadRecords();
    if (!this.auto) return;
    if (this.state === 'synced') this.state = 'waiting';
    const now = Date.now();
    this.waitingSince ??= now;
    // Each change starts the quiet wait again, but never past the latest time for the oldest change waiting.
    const quiet = Math.min(PUSH_QUIET_MS, this.waitingSince + PUSH_LATEST_MS - now);
    const wait = Math.max(0, quiet, this.lastPush + PUSH_PACE_MS - now);
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.round(false);
    }, wait);
  }

  /**
   * Sends what waits now (the page goes out of sight, or the player leaves the character); `full` also reads the
   * service's list (back on the start page, whose marks say which characters are open elsewhere).
   */
  now(full = false): Promise<void> {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    return this.round(full);
  }

  /**
   * One round: `full` reads the service's list too (downloads, deletes from other devices); otherwise only
   * this browser's changes go out. Rounds run one after the other. With auto sync off only a round the player
   * asked for runs (`byHand`, from syncNow()); the others are dropped.
   */
  round(full: boolean, byHand?: ByHand): Promise<void> {
    // On a bad line a round can take many seconds; the ones asked for meanwhile (a timer, a change, leaving a
    // character) would each wait for all before them, and an opening character for every one of them.
    if (this.next && !byHand) {
      this.next.full ||= full;
      return this.next.done;
    }
    const before = this.running;
    const next = { full, done: before };
    const run = async (): Promise<void> => {
      await before;
      // From here on it is under way: what changes now needs another round.
      if (this.next === next) this.next = null;
      // Checked when its turn comes: the switch may have been turned off while it waited.
      if (!this.account || !this.host.store() || (!this.account.auto && !byHand)) return;
      this.byHand = !!byHand;
      try {
        await this.roundNow(next.full || this.fullSoon || !!byHand, byHand);
      } finally {
        this.byHand = false;
      }
    };
    const guarded = async (): Promise<void> => {
      try {
        await run();
      } catch (err) {
        console.warn('Sync round failed:', err);
      }
    };
    this.running = guarded();
    next.done = this.running;
    // A round by hand carries the player's choices: nothing joins it.
    this.next = byHand ? null : next;
    return this.running;
  }

  private async roundNow(full: boolean, byHand?: ByHand): Promise<void> {
    const choices = byHand?.choices ?? {};
    const store = this.host.store();
    if (!store) return;
    this.state = 'syncing';
    this.lastPush = Date.now();
    // The round sends every change made so far; one made from now on waits afresh.
    this.waitingSince = null;
    // Only a list read with the lease in hand settles which copy is the newest: before, another device may still save.
    const holding = this.held?.granted ? this.held : null;
    try {
      const server = full ? await this.api.characters() : null;
      if (server) {
        this.fullSoon = false;
        this.server = Object.fromEntries(server.map((c) => [c.id, c]));
        this.devices = (await this.api.devices()).devices;
      }
      // "Take the synced copy": the service's copy comes in first (this one becomes a restore point), so the plan
      // below sees it unchanged.
      const takes = Object.keys(choices).filter((id) => choices[id] === 'take');
      // No synced copy left to take (deleted on another device, or removed): this one stays here as it is. Sent, it
      // would bring back the character (a change wins over a delete) with the very changes the player gave up.
      const gone = takes.filter((id) => this.server[id]?.deleted !== false);
      const available = takes.filter((id) => !gone.includes(id));
      const taken = await inTurn(available, (id) => this.download(store, id, true));
      const took = taken.some(Boolean);
      if (server) {
        const own = [...landed(await store.syncRecords(), server)];
        // From the record as it is now: the character may have been deleted here a moment ago.
        await inTurn(own, ([id, record]) =>
          store.changeSync(id, (now) => ({ ...record, ...(now?.deleted ? { deleted: true } : {}) })),
        );
      }
      const records = await store.syncRecords();
      const local = await store.list();
      const open = this.host.open();
      const leave = new Set([...Object.keys(choices).filter((id) => choices[id] === 'keep'), ...gone]);
      // The open character is left alone but for pushes, unless it opened before anyone knew whether it is the newest.
      const alone = open?.editing && open.id !== this.unchecked ? [open.id] : [];
      const steps = planSync(local, records, server, new Set(alone), leave);
      let failed = false;
      const attempt = async (step: SyncStep): Promise<boolean> => {
        try {
          return await this.carryOut(store, step, records);
        } catch (err) {
          // No connection, or signed out: that ends the round for all of them.
          if (err instanceof SyncOffline || refused(err, SIGNED_OUT)) throw err;
          // One character that can't be read or written: the others still sync.
          console.warn(`Sync of character ${step.id} failed:`, err);
          failed = true;
          return false;
        }
      };
      const changed = (await inTurn(steps, attempt)).some(Boolean) || took;
      this.lastContact = Date.now();
      await this.loadRecords();
      if (changed) await this.host.changed();
      if (!this.account) return;
      if (byHand) byHand.through = !gone.length && taken.every(Boolean);
      if (server && holding && this.held === holding) this.settleOpen(holding.id);
      // The service answers again: the lease it didn't answer for is due.
      if (this.held && !this.held.granted) void this.renewNow(this.held.id);
      if (!this.account.auto) {
        // Remembered across visits: the start page says when this device last synced.
        this.account = { ...this.account, lastSync: this.lastContact };
        this.rememberAccount();
        this.state = 'manual';
        return;
      }
      const waiting = (await store.list()).some((c) => changedHere(c, this.records[c.id]));
      this.state = waiting || failed ? 'waiting' : 'synced';
    } catch (err) {
      if (!this.account) return;
      if (refused(err, SIGNED_OUT)) {
        this.signedOut();
        return;
      }
      this.state = err instanceof SyncOffline ? 'offline' : this.account.auto ? 'waiting' : 'manual';
      if (!(err instanceof SyncOffline)) console.warn('Sync failed:', err);
    }
  }

  /** After a round with the lease in hand: the open character counts as checked once it is on the service's version. */
  private settleOpen(id: string): void {
    const there = this.server[id];
    if (this.unchecked === id && (!there || there.deleted || there.version === this.records[id]?.version))
      this.unchecked = null;
  }

  /** One step of a round; true when it changed the characters in the store. */
  private carryOut(store: CharacterStore, step: SyncStep, records: Map<string, SyncRecord>): Promise<boolean> {
    const steps: { [K in SyncStep['kind']]: (step: Extract<SyncStep, { kind: K }>) => Promise<boolean> } = {
      push: (s) => this.push(store, s.id, s.version),
      download: (s) => this.download(store, s.id, false),
      clash: (s) => this.settle(store, s.id, s.server),
      remove: async (s) => {
        // Changed here since the round began (its other steps can take long): the change wins, with the next full round.
        const mine = await store.get(s.id);
        if (mine && changedHere(mine.meta, (await store.syncRecords()).get(s.id))) {
          this.fullSoon = true;
          return false;
        }
        await store.delete(s.id);
        if (this.host.open()?.id === s.id) this.host.removed(s.id);
        return true;
      },
      delete: (s) => this.sendDelete(store, s.id, s.version),
      drop: async (s) => {
        await store.setSync(s.id, null);
        return false;
      },
      adopt: async (s) => {
        const updated = (s.server.meta as { updated: string }).updated;
        await store.setSync(s.id, { ...records.get(s.id), version: s.server.version, pushed: updated });
        return false;
      },
    };
    return (steps[step.kind] as (step: SyncStep) => Promise<boolean>)(step);
  }

  private async push(store: CharacterStore, id: string, version: number): Promise<boolean> {
    const character = await store.get(id);
    if (!character) return false;
    const sent = character.meta.updated;
    const data = await packData(character.data);
    // Went out before without an answer: a refusal now says nothing about that first try.
    let again = false;
    await store.changeSync(id, (now) => {
      again = now?.sending?.includes(sent) ?? false;
      return again && now ? now : withSending(now, sent);
    });
    try {
      const answer = await this.api.save(id, version, serverMeta(character.meta), data);
      // Deleted here meanwhile (a new one without a note, as nobody knew it yet): it stays deleted, over the version
      // just saved.
      const gone = !(await store.get(id));
      await store.changeSync(id, (now) => ({
        version: answer.version,
        pushed: sent,
        ...(gone || now?.deleted ? { deleted: true } : {}),
      }));
      // The first push of a character open here: now there is something to hold.
      if (version === 0 && this.held?.id === id) await this.renewNow(id);
      const known = this.server[id];
      if (known) this.server[id] = { ...known, version: answer.version, deleted: false };
    } catch (err) {
      if (!(err instanceof SyncRefused)) throw err;
      if (!again) await store.changeSync(id, (now) => withoutSending(now, sent));
      // Saved meanwhile from another copy: the next full round keeps this one as a restore point.
      if (err.status === NEWER_VERSION) this.fullSoon = true;
      else if (err.status === OPEN_ELSEWHERE) {
        // The character open here was taken over on another device: say so now rather than at the next renewal
        // (up to 45 s of typing that would only end up as a restore point). Otherwise it goes out once that
        // device lets go.
        if (this.held?.id === id && err.lease) {
          this.lose(id, err.lease);
        } else if (this.byHand && err.lease) {
          // "Sync now" with auto sync off: the player should know why this one is still waiting.
          const name = character.meta.name || this.texts().unnamed;
          this.host.note('info', fill(this.texts().syncWaitsOpenOn, { name, device: err.lease.device }));
        }
      } else if (err.status === CAP_REACHED) {
        // The character stays here, unsent; each round tries again, so it goes out once there is room.
        if (!this.capped.has(id)) {
          this.capped.add(id);
          const name = character.meta.name || this.texts().unnamed;
          // Two caps answer 403: the number of characters, and the megabytes they take together.
          const text =
            err.body.error === 'too much data' ? this.texts().syncTooMuchData : this.texts().syncTooManyCharacters;
          this.host.note('error', fill(text, { name, max: capOf(err) }));
        }
      } else console.warn('Sync refused a save:', err);
    }
    return false;
  }

  /** The service's copy into the store; `clash`: this browser's copy first becomes a restore point. */
  private async download(store: CharacterStore, id: string, clash: boolean): Promise<boolean> {
    const t = this.texts();
    const before = await store.get(id);
    const full = await this.api.character(id);
    const meta = localMeta(full.meta, id, (await store.get(id))?.meta);
    if (!meta) return false;
    const data = await unpackData(full.data);
    // Asked now, not when the round began: the character may have opened since.
    const open = this.host.open();
    const swaps = open?.id === id && open.editing;
    const put = async (): Promise<boolean> => {
      const here = await store.get(id);
      if (before && !here) {
        // Deleted here while the copy was on its way: it stays deleted, over the version just fetched.
        await store.changeSync(id, (now) => ({ pushed: '', ...now, version: full.version, deleted: true }));
        return false;
      }
      // Changed here while the copy was on its way: overwriting would lose that change without a word. The next full
      // round finds two copies that went apart and asks.
      const mine = clash ? undefined : here;
      const record = mine && (await store.syncRecords()).get(id);
      if (mine && record && !record.deleted && changedHere(mine.meta, record)) return false;
      // Opened since `swaps`: its sheet may have been read already, and its first save would overwrite
      // this copy unseen. Nothing waits between here and the write.
      const now = this.host.open();
      if (!swaps && now?.id === id && now.editing) return false;
      const point = clash ? 'sync' : undefined;
      await store.putSynced({ meta, data }, { version: full.version, pushed: meta.updated }, point);
      return true;
    };
    if (!(swaps ? await this.host.swap(id, clash, put) : await put())) {
      this.fullSoon = true;
      return false;
    }
    if (swaps && !clash) {
      const device = full.device ?? t.syncAnotherDevice;
      this.host.note('info', fill(t.syncNewerHere, { name: meta.name || t.unnamed, device }));
    }
    if (clash) {
      const device = full.device ?? t.syncAnotherDevice;
      this.host.note('info', fill(t.syncKeptHere, { name: meta.name || t.unnamed, device }));
    }
    if (!swaps && this.host.open()?.id === id) await this.host.replaced(id);
    return true;
  }

  /**
   * A clash: the player picks a copy. The service's: this one becomes a restore point and the service's comes in.
   * This one: the service's becomes a restore point here, and this one goes out over it (the other devices take
   * it with their next round). Not now: asked again on the next page load, nothing sent meanwhile.
   */
  private async settle(store: CharacterStore, id: string, server: ServerCharacter): Promise<boolean> {
    const mine = await store.get(id);
    if (!mine || this.postponed.has(id)) return false;
    const answer = await this.host.pick({
      id,
      name: mine.meta.name,
      here: mine.meta.updated,
      // When the copy itself changed on its device (as `here`), not when it reached the service.
      there: Date.parse(serverUpdated(server) ?? '') || server.updated,
      device: server.device,
    });
    if (answer === 'later') {
      this.postponed.add(id);
      return false;
    }
    if (answer === 'there') return this.download(store, id, true);
    const t = this.texts();
    const full = await this.api.character(id);
    const meta = localMeta(full.meta, id, mine.meta);
    if (!meta) return false;
    await store.addPoint({ meta, data: await unpackData(full.data) }, 'sync');
    // The answer stands: this copy now counts as a change over the service's version (`pushed` matches no copy),
    // so a refused push (open on the other device, 423) goes out with a later round instead of asking again and
    // keeping another restore point each time. Saved there meanwhile (409): a real new clash, asked then.
    await store.setSync(id, { version: full.version, pushed: '' });
    await this.push(store, id, full.version);
    const device = full.device ?? t.syncAnotherDevice;
    this.host.note('info', fill(t.syncKeptTheirs, { name: mine.meta.name || t.unnamed, device }));
    return false;
  }

  private async sendDelete(store: CharacterStore, id: string, version: number): Promise<boolean> {
    try {
      await this.api.remove(id, version);
      await store.setSync(id, null);
    } catch (err) {
      if (!(err instanceof SyncRefused)) throw err;
      if (err.status === NOT_FOUND) await store.setSync(id, null);
      // Changed elsewhere, or a save from here whose answer got lost: the service's list tells which, and the plan
      // then takes the newer copy or deletes over it.
      else if (err.status === NEWER_VERSION) this.fullSoon = true;
      // Open on another device, or no time for it now ("too many requests"): said again with the next round. Dropping
      // the note here once brought the character back on every device.
      else if (err.status !== OPEN_ELSEWHERE) console.warn('Sync refused a delete:', err);
    }
    return false;
  }

  private async loadRecords(): Promise<void> {
    const store = this.host.store();
    if (!store) return;
    this.records = Object.fromEntries(await store.syncRecords());
  }

  /** The service says this device's token is no good (forgotten on another device, or a new code). */
  private signedOut(): void {
    // Another tab may have signed in again since: this one is out all the same, but the browser isn't.
    const elsewhere = this.signedInElsewhere();
    this.dropAccount();
    this.host.note('error', elsewhere ? this.texts().syncSignedInElsewhere : this.texts().syncSignedOut);
  }

  /** Whether the browser remembers another sign-in than this tab's: a newer one, made in another tab. */
  private signedInElsewhere(): boolean {
    const stored = readAccount(this.storage);
    return stored !== null && stored.token !== this.account?.token;
  }

  /**
   * Stores a change to this tab's account, unless the browser's sign-in is no longer this tab's: an old tab would
   * otherwise put its dead token back over a newer one, or over none.
   */
  private rememberAccount(): void {
    if (this.account && readAccount(this.storage)?.token === this.account.token) {
      writeAccount(this.account, this.storage);
    }
  }

  private dropAccount(): void {
    if (!this.signedInElsewhere()) writeAccount(null, this.storage);
    this.letGo();
    this.unchecked = null;
    this.account = null;
    this.state = 'off';
    this.server = {};
    this.devices = [];
  }

  // ---- Leases: "open on another device" ----

  /**
   * Holds the character for this device while it is open (`takeOver`: from the device that has it). Offline, or
   * without an answer within `patience` ms, it opens for changes anyway: they go out once the service answers again,
   * and an answer that comes later still counts (`answered`).
   */
  async hold(id: string, takeOver = false, patience = OPEN_PATIENCE_MS): Promise<Hold> {
    // Another character opens instead of the one before (two quick taps on a bad line).
    if (this.wanted !== null && this.wanted !== id) this.release(this.wanted);
    this.letGo();
    this.wanted = id;
    // Auto sync off: this device sends nothing by itself, so it doesn't keep the others from opening it.
    if (!this.account?.auto) return { held: true };
    this.unchecked = id;
    const held = this.renew(id);
    const asked = this.askLease(held, takeOver);
    let late = false;
    this.asking = asked.then((hold) => {
      if (late) this.answered(held, hold);
    });
    const hold = await within(asked, patience);
    if (!hold) {
      late = true;
      return { held: false, offline: true };
    }
    if ('lease' in hold && this.held === held) this.letGo();
    return hold;
  }

  /** Asks the service for the lease; signs out on a 401. */
  private async askLease(held: Held, takeOver: boolean): Promise<Hold> {
    try {
      await this.api.hold(held.id, takeOver);
    } catch (err) {
      if (refused(err, OPEN_ELSEWHERE) && err.lease) return { held: false, lease: err.lease };
      if (refused(err, SIGNED_OUT)) this.signedOut();
      else if (!(err instanceof SyncRefused)) {
        if (this.held === held) {
          this.state = 'offline';
          held.retry = setTimeout(() => void this.renewNow(held.id), LEASE_RETRY_MS);
        }
        return { held: false, offline: true };
      }
      // Not at the service yet (new here): the lease starts once its first push has put it there.
    }
    held.granted = true;
    return { held: true };
  }

  /** The service's answer about a lease came while the character is open here already. */
  private answered(held: Held, hold: Hold): void {
    if (this.held !== held) return;
    if ('lease' in hold) this.lose(held.id, hold.lease, false);
    // Ours: whether this is the newest copy is still open.
    else if (hold.held && this.unchecked === held.id) void this.round(true);
  }

  private renew(id: string): Held {
    const timer = setInterval(() => void this.renewNow(id), LEASE_RENEW_MS);
    this.held = { id, timer, retry: null, granted: false };
    return this.held;
  }

  private async renewNow(id: string): Promise<void> {
    const held = this.held;
    if (held?.id !== id) return;
    if (held.retry) clearTimeout(held.retry);
    held.retry = null;
    const first = !held.granted;
    const asked = this.askLease(held, false);
    this.asking = asked;
    const hold = await asked;
    if (this.held !== held) return;
    // Taken over on another device: stop renewing, and the open character turns read-only here.
    if ('lease' in hold) this.lose(id, hold.lease, !first);
    else if (hold.held && (this.state === 'offline' || this.unchecked === id)) void this.round(true);
  }

  /** Another device has the character open here. */
  private lose(id: string, lease: Lease, taken = true): void {
    this.letGo();
    this.unchecked = null;
    this.host.lost(id, lease, taken);
  }

  /** Stops renewing the lease, without telling the service (it lapses by itself). */
  private letGo(): void {
    if (this.held) {
      clearInterval(this.held.timer);
      if (this.held.retry) clearTimeout(this.held.retry);
    }
    this.held = null;
  }

  /**
   * The character is closed here: the lease goes, so another device can open it without asking. Renewing stops at
   * once, but the service hears of it only after the round already queued (close() sends the last changes first):
   * let go earlier and the next device could open the older copy and hold it, refusing the last changes from here.
   */
  release(id: string): void {
    if (this.wanted !== id) return;
    // Without a lease (shown read-only, auto sync off) there is nothing to tell the service.
    const held = this.held?.id === id;
    this.letGo();
    this.wanted = null;
    if (this.unchecked === id) this.unchecked = null;
    if (!this.account || !held) return;
    // A lease request still on its way would take the lease again after it was let go.
    void Promise.allSettled([this.running, this.asking]).then(() => {
      // Opened again here meanwhile: the lease is this device's again.
      if (this.wanted === id || !this.account) return;
      return this.quietly(() => this.api.release(id));
    });
  }

  /** A call whose failure doesn't matter (the lease lapses by itself). */
  private async quietly(call: () => Promise<void>): Promise<void> {
    try {
      await call();
    } catch {
      // Nothing to do.
    }
  }

  // ---- Auto sync on or off ----

  /**
   * Turns auto sync on or off for this device. On: the regular rounds start, with one at once. Off: they stop, and
   * the lease of a character held here goes (it lapses at the service by itself).
   */
  setAuto(on: boolean): void {
    if (!this.account || this.account.auto === on) return;
    this.account = { ...this.account, auto: on, lastSync: this.lastSync };
    this.rememberAccount();
    this.switched(on);
  }

  /**
   * Auto sync back on, after a round with the player's choices for what changed here meanwhile. It stays off when that
   * round didn't get through or a synced copy to take didn't come in: the next round would send the very changes the
   * player gave up.
   */
  async switchOn(choices: Readonly<Record<string, SyncChoice>>): Promise<void> {
    const byHand: ByHand = { choices };
    await this.roundByHand(byHand);
    if (byHand.through) this.setAuto(true);
    else if (this.account) this.host.note('error', this.texts().syncStillOff);
  }

  /** The account as stored changed (another tab): takes over its switch. Public for the tests. */
  followStoredAccount(): void {
    const stored = readAccount(this.storage);
    if (!this.account || !stored || stored.token !== this.account.token || stored.auto === this.account.auto) return;
    this.account = { ...this.account, auto: stored.auto, lastSync: stored.lastSync ?? this.lastSync };
    this.switched(stored.auto);
  }

  private switched(on: boolean): void {
    if (on) {
      this.state = 'syncing';
      this.start();
    } else {
      this.stopRounds();
      this.letGo();
      this.unchecked = null;
      this.state = 'manual';
    }
  }

  /**
   * "Sync now": one full round, auto sync on or off. `choices`: what happens to each character changed here (see
   * SyncChoice); the rest are sent.
   */
  syncNow(choices: Readonly<Record<string, SyncChoice>> = {}): Promise<void> {
    return this.roundByHand({ choices });
  }

  private roundByHand(byHand: ByHand): Promise<void> {
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    return this.round(true, byHand);
  }

  /** The characters changed here since the last sync, oldest change first: what "Sync now" asks about. */
  async waiting(): Promise<WaitingCharacter[]> {
    const store = this.host.store();
    if (!this.account || !store) return [];
    const records = await store.syncRecords();
    return (
      (await store.list())
        .filter((c) => changedHere(c, records.get(c.id)))
        .sort((a, b) => a.updated.localeCompare(b.updated))
        // Known: synced before, and not deleted at the service as far as the last list said.
        .map((c) => ({
          id: c.id,
          name: c.name,
          updated: c.updated,
          known: (records.get(c.id)?.version ?? 0) > 0 && this.server[c.id]?.deleted !== true,
        }))
    );
  }

  // ---- The code, the devices ----

  /** Signs this device in with the player's code and syncs; the reason when it didn't work. */
  async connect(code: string, name: string): Promise<SyncConnect> {
    try {
      const answer = await this.api.login(code, name);
      this.account = {
        token: answer.token,
        player: answer.player,
        device: answer.device,
        name,
        auto: true,
        lastSync: null,
      };
      writeAccount(this.account, this.storage);
    } catch (err) {
      if (err instanceof SyncRefused) {
        if (err.status === CAP_REACHED) return { full: capOf(err) };
        return err.status === TOO_MANY_TRIES ? 'wait' : 'wrong';
      }
      return 'offline';
    }
    this.state = 'waiting';
    this.startRounds();
    await this.round(true);
    return 'ok';
  }

  /** The page started with auto sync off, and the device was forgotten since: a new sign-in has it on again. */
  private startRounds(): void {
    if (this.started && !this.roundTimer) this.start();
  }

  /** What an invite link is for (whose, which campaigns, until when), or why it won't work. Uses nothing up. */
  async preview(invite: string): Promise<InvitePreview | 'used' | 'wait' | 'offline'> {
    try {
      return await this.api.invite(invite);
    } catch (err) {
      if (err instanceof SyncRefused) return err.status === TOO_MANY_TRIES ? 'wait' : 'used';
      return 'offline';
    }
  }

  /**
   * Opens an invite link: the service makes the player's code and signs this device in with it, then the device
   * syncs. Only on a device without a code: the sync records here belong to the player signed in, and another
   * player's first round would read them as theirs (the join window asks to forget this device first).
   */
  async join(invite: string, name: string): Promise<SyncJoin> {
    if (this.account) return 'signedIn';
    let answer: Awaited<ReturnType<SyncApi['join']>>;
    try {
      answer = await this.api.join(invite, name);
    } catch (err) {
      if (err instanceof SyncRefused) return err.status === TOO_MANY_TRIES ? 'wait' : 'used';
      return 'offline';
    }
    this.account = {
      token: answer.token,
      player: answer.player,
      device: answer.device,
      name,
      auto: true,
      lastSync: null,
    };
    writeAccount(this.account, this.storage);
    this.state = 'waiting';
    this.startRounds();
    void this.round(true);
    return { code: answer.code, player: answer.player, campaigns: answer.campaigns };
  }

  /** The player's devices, newest first (the Devices window). */
  async listDevices(): Promise<SyncDevice[] | null> {
    try {
      this.devices = (await this.api.devices()).devices;
      return this.devices;
    } catch (err) {
      if (refused(err, SIGNED_OUT)) this.signedOut();
      return null;
    }
  }

  /** Signs another of the player's devices out (a lost phone); false when the service couldn't be reached. */
  async forgetDevice(id: number): Promise<boolean> {
    try {
      await this.api.forgetDevice(id);
    } catch (err) {
      if (!refused(err, NOT_FOUND)) return false;
    }
    this.devices = this.devices.filter((d) => d.id !== id);
    return true;
  }

  /**
   * "Forget this device": sends what waits, signs the device out and takes the synced characters out of this
   * browser (a shared laptop; they stay on the player's other devices). `waiting`: changes here couldn't be sent,
   * so nothing happened; `offline`: the service didn't answer; `elsewhere`: another tab signed this browser in again,
   * and the characters are that sign-in's now.
   */
  async forgetThisDevice(): Promise<'ok' | 'waiting' | 'offline' | 'kept' | 'elsewhere'> {
    const store = this.host.store();
    const account = this.account;
    if (!store || !account) return 'ok';
    if (this.signedInElsewhere()) return 'elsewhere';
    // The player asked for it: runs with auto sync off too. Off, the changes made here stay out of it: whether a
    // try-out goes to the other devices is answered in "Sync now", never by forgetting the device.
    const kept = account.auto ? [] : await this.waiting();
    await this.round(true, { choices: Object.fromEntries(kept.map((c) => [c.id, 'keep' as const])) });
    const records = await store.syncRecords();
    const local = await store.list();
    if (local.some((c) => changedHere(c, records.get(c.id))) || [...records.values()].some((r) => r.deleted)) {
      return this.state === 'offline' ? 'offline' : kept.length ? 'kept' : 'waiting';
    }
    try {
      await this.api.forgetDevice(account.device);
    } catch (err) {
      // 401: signed out already.
      if (!(err instanceof SyncRefused)) return 'offline';
    }
    await inTurn([...records.keys()], (id) => store.delete(id));
    this.dropAccount();
    this.records = {};
    await this.host.changed();
    return 'ok';
  }
}
