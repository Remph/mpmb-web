// The game master's data in the browser's IndexedDB: a database of its own ("mpmb-web-dm"), apart from the
// characters, so the area never touches a player's sheet. Version 1 held the own monsters; version 2 adds the
// encounters and the running fight, version 3 the campaigns, version 4 their sessions, each a store of its own.
import type { DmCampaign } from './campaign.ts';
import type { Encounter, Fight } from './encounter.ts';
import type { Monster } from './monster.ts';
import { isAbout, type DmSession } from './session.ts';

const DB_NAME = 'mpmb-web-dm';
const DB_VERSION = 4;
const MONSTERS = 'monsters';
const ENCOUNTERS = 'encounters';
/** The running fight, at most one; kept so a reload or a closed tab doesn't lose it. */
const FIGHTS = 'fights';
const CAMPAIGNS = 'campaigns';
/**
 * The sessions and the pages about the campaigns, each on its own and not inside its campaign: with the notes open in
 * one tab and a fight in another, a name typed there writes the campaign, and would write old notes along with it.
 */
const SESSIONS = 'sessions';
const STORES = [MONSTERS, ENCOUNTERS, FIGHTS, CAMPAIGNS, SESSIONS] as const;
type StoreName = (typeof STORES)[number];

/** A change to campaigns, encounters and sessions that belongs together: written whole or not at all. */
export interface CampaignChange {
  campaigns?: readonly DmCampaign[];
  encounters?: readonly Encounter[];
  sessions?: readonly DmSession[];
  /** Ids of what goes. */
  gone?: { campaigns?: readonly string[]; encounters?: readonly string[]; sessions?: readonly string[] };
}

/** A request as a promise. */
const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')));
  });

/**
 * Resolves when the transaction is written, so a reload right after can't lose it. Called once everything is asked for:
 * the commit goes out at once instead of when the browser finds nothing more to come, which is too late for a text
 * saved while the page is being left (Firefox then drops the transaction).
 */
const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('error', () => reject(tx.error ?? new Error('IndexedDB transaction failed')));
    tx.addEventListener('abort', () => reject(tx.error ?? new Error('IndexedDB transaction aborted')));
    tx.commit();
  });

const byAge = (campaigns: readonly DmCampaign[]): DmCampaign[] =>
  [...campaigns].sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id));

export class DmStore {
  private constructor(private readonly db: IDBDatabase) {}

  /** Opens (and on the first visit creates) the database. `factory` is a stand-in in tests. */
  static async open(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<DmStore> {
    const request = factory.open(name, DB_VERSION);
    request.addEventListener('upgradeneeded', () => {
      const db = request.result;
      // Each store that is missing, so an older database keeps what it has and gains the rest. Its encounters get
      // their campaign in settle(), which knows the party.
      STORES.filter((store) => !db.objectStoreNames.contains(store)).forEach((store) =>
        db.createObjectStore(store, { keyPath: 'id' }),
      );
    });
    const db = await done(request);
    // A newer version in another tab (a deploy came between them): let it upgrade; this tab reloads its list later.
    db.addEventListener('versionchange', () => db.close());
    return new DmStore(db);
  }

  private async all<T>(store: StoreName): Promise<T[]> {
    const tx = this.db.transaction(store, 'readonly');
    return done(tx.objectStore(store).getAll() as IDBRequest<T[]>);
  }

  /** Adds or replaces items, all or none. */
  private async putIn(store: StoreName, items: readonly object[]): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    items.forEach((item) => tx.objectStore(store).put(item));
    await committed(tx);
  }

  private async deleteIn(store: StoreName, id: string): Promise<void> {
    const tx = this.db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(id);
    await committed(tx);
  }

  /** Every own monster, by name. */
  async list(): Promise<Monster[]> {
    return (await this.all<Monster>(MONSTERS)).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Adds or replaces monsters, all or none. */
  put(...monsters: Monster[]): Promise<void> {
    return this.putIn(MONSTERS, monsters);
  }

  delete(id: string): Promise<void> {
    return this.deleteIn(MONSTERS, id);
  }

  /**
   * Makes sure that there is a campaign and that every encounter belongs to one, before they are read. Encounters from
   * before there were campaigns have none; one saved in a tab where its campaign was still there, after another tab
   * deleted that, would show nowhere. Both go into the oldest campaign, or into `first` when there is none yet. So do
   * sessions; the page about a deleted campaign becomes a session there, since that campaign has a page of its own.
   * Resolves to whether `first` was needed. One transaction, so two tabs opening at once can't both add one.
   */
  async settle(first: DmCampaign): Promise<boolean> {
    const tx = this.db.transaction([CAMPAIGNS, ENCOUNTERS, SESSIONS], 'readwrite');
    const campaigns = tx.objectStore(CAMPAIGNS);
    const encounters = tx.objectStore(ENCOUNTERS);
    const sessions = tx.objectStore(SESSIONS);
    const kept = byAge(await done(campaigns.getAll() as IDBRequest<DmCampaign[]>));
    const stored = await done(encounters.getAll() as IDBRequest<Encounter[]>);
    const written = await done(sessions.getAll() as IDBRequest<DmSession[]>);
    if (!kept.length) campaigns.put(first);
    const home = kept[0] ?? first;
    const ids = new Set([home, ...kept].map((campaign) => campaign.id));
    stored
      .filter((encounter) => !ids.has(encounter.campaignId))
      .forEach((encounter) => encounters.put({ ...encounter, campaignId: home.id }));
    written
      .filter((session) => !ids.has(session.campaignId))
      .forEach((session) => {
        sessions.delete(session.id);
        const id = isAbout(session) ? `sess:${crypto.randomUUID()}` : session.id;
        sessions.put({ ...session, id, campaignId: home.id });
      });
    await committed(tx);
    return !kept.length;
  }

  /** Every campaign, the oldest first. */
  async campaigns(): Promise<DmCampaign[]> {
    return byAge(await this.all<DmCampaign>(CAMPAIGNS));
  }

  /** Writes and deletes campaigns, encounters and sessions, all or none. */
  async change({ campaigns = [], encounters = [], sessions = [], gone = {} }: CampaignChange): Promise<void> {
    const tx = this.db.transaction([CAMPAIGNS, ENCOUNTERS, SESSIONS], 'readwrite');
    campaigns.forEach((campaign) => tx.objectStore(CAMPAIGNS).put(campaign));
    encounters.forEach((encounter) => tx.objectStore(ENCOUNTERS).put(encounter));
    sessions.forEach((session) => tx.objectStore(SESSIONS).put(session));
    gone.campaigns?.forEach((id) => tx.objectStore(CAMPAIGNS).delete(id));
    gone.encounters?.forEach((id) => tx.objectStore(ENCOUNTERS).delete(id));
    gone.sessions?.forEach((id) => tx.objectStore(SESSIONS).delete(id));
    await committed(tx);
  }

  /** Every encounter, the newest changed first. */
  async encounters(): Promise<Encounter[]> {
    return (await this.all<Encounter>(ENCOUNTERS)).sort((a, b) => b.changed.localeCompare(a.changed));
  }

  /** Every session and every page about a campaign. */
  sessions(): Promise<DmSession[]> {
    return this.all<DmSession>(SESSIONS);
  }

  /** The running fight, or null. */
  async fight(): Promise<Fight | null> {
    return (await this.all<Fight>(FIGHTS))[0] ?? null;
  }

  /** Keeps the running fight; a fight started anew replaces the one before. */
  async putFight(fight: Fight): Promise<void> {
    const tx = this.db.transaction(FIGHTS, 'readwrite');
    const store = tx.objectStore(FIGHTS);
    store.clear();
    store.put(fight);
    await committed(tx);
  }

  async endFight(): Promise<void> {
    const tx = this.db.transaction(FIGHTS, 'readwrite');
    tx.objectStore(FIGHTS).clear();
    await committed(tx);
  }

  close(): void {
    this.db.close();
  }
}
