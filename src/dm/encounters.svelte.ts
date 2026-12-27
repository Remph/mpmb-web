// The campaigns, their encounters and sessions and the running fight as the area's state, kept in step with the database
// (store.ts) on every change. One state for all of them: a campaign and what belongs to it are written together. Like
// the own monsters (own.svelte.ts): read when the area opens, a failure remembered and shown, the database opened
// afresh on the next try.
import { newCampaign, type DmCampaign } from './campaign.ts';
import { encounterOf, fightOf, withLeft, type Encounter, type Fight, type Loot, type LootChange } from './encounter.ts';
import { sameInFile, type LoadedFile } from './file.ts';
import { joinedWith, type Here } from './file-changes.ts';
import { aboutId, aboutPage, isAbout, newestFirst, newSession, type DmSession } from './session.ts';
import { OtherTabs } from './other-tabs.ts';
import { dmSettings } from './settings.svelte.ts';
import { byAge, changeOf, DmStore, idsIn, laidOver, type DmChange } from './store.ts';
import { safeReload } from '../reload.svelte.ts';
import { typing } from '../typed.svelte.ts';

/** A change that the database didn't take yet. */
interface Unsaved {
  /** Its place in the order they were made. */
  nr: number;
  change: DmChange;
}

class EncountersState {
  /** The oldest first; at least one once the first read is done. */
  campaigns: DmCampaign[] = $state([]);
  /** The campaign that is open: what the Session and Encounters places show. */
  readonly campaign: DmCampaign | undefined = $derived(
    this.campaigns.find((c) => c.id === dmSettings.current.openCampaign) ?? this.campaigns[0],
  );
  /** The encounters of every campaign, the newest changed first. */
  list: Encounter[] = $state([]);
  /** The sessions of every campaign and the pages about them, in no order (sessionsOf, about). */
  sessions: DmSession[] = $state([]);
  fight: Fight | null = $state(null);
  /** The fights that ended while this page is open, by id (setFight). */
  private readonly over = new Set<string>();
  /** The encounter just made, until its page has picked its name to be typed over. */
  fresh: string | null = null;
  /** Loot rows on their way to the Lager or to a player, by id: whether they got there isn't known yet. */
  underway: string[] = $state([]);
  /** False until the first read is done, so nothing flashes "no fight running" on a reload. */
  ready = $state(false);
  /** The last read of the database failed: what it holds isn't all on screen. */
  private unread = $state(false);
  /** Changes that couldn't be written, the oldest first. They are on screen, and gone once the page is closed. */
  private unsaved: Unsaved[] = $state.raw([]);
  readonly failed: boolean = $derived(this.unread || this.unsaved.length > 0);
  /**
   * Counts the campaign files loaded. The open encounter's and campaign's fields are keyed on it: they keep their own
   * copies of names and notes, which a file replacing them would otherwise leave stale (and the next blur would write
   * them back over the file's).
   */
  loads = $state(0);
  /**
   * The fight as it is now was changed in another tab. That one tells the players whose turn it is; said by both, an
   * older turn could arrive after a newer one.
   */
  fightFromElsewhere = false;
  /** Counts the changes to the fight that came from another tab. */
  fightsElsewhere = $state(0);
  /** Counts the changes made here (not shown anywhere, so not state). */
  private changes = 0;
  /** Every change the database doesn't hold yet: the unsaved ones, and those on their way there. */
  private readonly pending = new Set<Unsaved>();
  /** By id: the newest change that writes or deletes it. An older one, tried again later, leaves it alone. */
  private readonly newest = new Map<string, number>();
  /** The unsaved changes being tried again, or null. */
  private catchingUp: Promise<void> | null = null;
  /** Settles when every change's write so far is done, failed or not. */
  private written: Promise<unknown> = Promise.resolve();
  private store: Promise<DmStore> | null = null;
  /** The first campaign as made here, with the party typed in before campaigns had their own. */
  private made: DmCampaign | null = null;
  private readonly otherTabs = new OtherTabs('encounters', () => this.load(true));

  private database(): Promise<DmStore> {
    this.store ??= DmStore.open().then(async (store) => {
      await this.settle(store);
      return store;
    });
    return this.store;
  }

  /** The campaign for a database that has none yet: the one made here, as it is by now. */
  private first(): DmCampaign {
    const made = this.campaigns.find((c) => c.id === this.made?.id) ?? this.campaigns[0];
    if (made) return $state.snapshot(made) as DmCampaign;
    this.made ??= newCampaign('', new Date(), dmSettings.current.party);
    return this.made;
  }

  /**
   * Gives the database its first campaign (DmStore.settle). Before every read, and also before the first change after a
   * failed read: a campaign added then would be the only one stored, and the party and encounters from before would
   * have no campaign of their own. Only once a campaign holds the names may the settings let go of them. A campaign that
   * couldn't be written yet still counts as one: what belongs to it may be stored already, and has to stay with it.
   */
  private async settle(store: DmStore): Promise<void> {
    const coming = [...this.pending].flatMap((entry) => this.newestOf(entry).campaigns ?? []).map(({ id }) => id);
    if ((await store.settle(this.first(), coming)) && dmSettings.current.party.length) dmSettings.set({ party: [] });
  }

  /**
   * Runs work against the database, a second time with it opened afresh when it fails: a connection can break (an
   * update in another tab closes it, a tablet drops it in the background) while the next one works. False when neither
   * did.
   */
  private async run(work: (store: DmStore) => Promise<void>, again = true): Promise<boolean> {
    const opened = this.database();
    try {
      await work(await opened);
      return true;
    } catch {
      if (this.store === opened) this.store = null;
      return again ? this.run(work, false) : false;
    }
  }

  /** What is still the newest of a change. */
  private newestOf({ nr, change }: Unsaved): DmChange {
    return changeOf(change, (id) => this.newest.get(id) === nr);
  }

  /** Writes what is still the newest of a change. */
  private async keep(entry: Unsaved): Promise<boolean> {
    const ok = await this.run((store) => store.change(this.newestOf(entry)));
    if (ok) {
      this.pending.delete(entry);
      this.otherTabs.tell();
    }
    return ok;
  }

  /**
   * A change: counted, and its write is waited for by a read that runs at the same time (load). One that can't be
   * written is kept and goes out with the next that can.
   */
  private write(change: DmChange): Promise<boolean> {
    this.changes += 1;
    const entry = { nr: this.changes, change };
    idsIn(change).forEach((id) => this.newest.set(id, entry.nr));
    this.pending.add(entry);
    const done = this.keep(entry).then(async (ok) => {
      if (ok) {
        await this.catchUp();
        // The database works again after a failed read: what it holds belongs on screen.
        if (this.unread) void this.load();
      } else this.unsaved = [...this.unsaved, entry].sort((a, b) => a.nr - b.nr);
      return ok;
    });
    this.written = Promise.all([this.written, done]);
    return done;
  }

  /** Tries the unsaved changes again, each on its own: one the browser has no room for doesn't hold up the rest. */
  private catchUp(): Promise<void> {
    this.catchingUp ??= this.unsaved
      .reduce<Promise<void>>(async (before, entry) => {
        await before;
        if (await this.keep(entry)) this.unsaved = this.unsaved.filter((other) => other !== entry);
      }, Promise.resolve())
      .finally(() => (this.catchingUp = null));
    return this.catchingUp;
  }

  /**
   * Reads the campaigns, the encounters and the fight; called each time the area opens. A change made meanwhile (a
   * quick "+ New" while the database still opens) must not be undone by it: the read starts only after the writes of
   * the changes so far, and runs again when another change comes during it. Without that the read put back the list
   * from before the new encounter, whose page then said "not found". What the database didn't take stays on screen.
   * `told`: another tab changed something (OtherTabs).
   */
  async load(told = false): Promise<void> {
    this.otherTabs.listen();
    if (told) dmSettings.followFirstEvening();
    await this.catchUp();
    const read = await this.run(async (store) => {
      let seen: number;
      let left: readonly Unsaved[];
      let campaigns: DmCampaign[];
      let list: Encounter[];
      let sessions: DmSession[];
      let fight: Fight | null;
      do {
        seen = this.changes;
        await this.written;
        // Asked before the read: one that is written while it runs is missing in what it brings.
        left = this.unsaved;
        await this.settle(store);
        campaigns = await store.campaigns();
        list = (await store.encounters()).map(encounterOf);
        sessions = await store.sessions();
        fight = await store.fight();
      } while (seen !== this.changes);
      const missing = left.map((entry) => this.newestOf(entry));
      const over = missing.reduce<{
        campaigns: DmCampaign[];
        list: Encounter[];
        sessions: DmSession[];
        fight: Fight | null;
      }>(
        (now, change) => ({
          campaigns: laidOver(now.campaigns, change.campaigns, change.gone?.campaigns),
          list: laidOver(now.list, change.encounters, change.gone?.encounters),
          sessions: laidOver(now.sessions, change.sessions, change.gone?.sessions),
          fight: change.fight === undefined ? now.fight : change.fight,
        }),
        { campaigns, list, sessions, fight },
      );
      this.campaigns = byAge(over.campaigns);
      this.list = over.list.sort((a, b) => b.changed.localeCompare(a.changed));
      this.sessions = over.sessions;
      const now = over.fight && fightOf(over.fight, this.campaignOf(over.fight));
      if (told && JSON.stringify(now) !== JSON.stringify(this.fight)) {
        this.fightFromElsewhere = true;
        this.fightsElsewhere += 1;
      }
      this.runs(now);
    });
    this.unread = !read;
    // Without a database the area still works until the page is closed.
    if (!read && !this.campaigns.length) this.campaigns = [this.first()];
    this.ready = true;
  }

  /**
   * Adds or replaces an encounter; it moves to the top as the newest changed. The list changes at once, before the
   * database: a field left by a tap on "+" saves twice in a row, and the second save must start from the first one's
   * result, not from the encounter as it was (the name or notes typed were lost).
   */
  save(encounter: Encounter): Promise<boolean> {
    // A plain copy: the list's items are the state's proxies, which IndexedDB can't store.
    const changed = { ...($state.snapshot(encounter) as Encounter), changed: new Date().toISOString() };
    const old = this.list.find((e) => e.id === changed.id);
    // Loot a fight left isn't in a file, and a box that is only left again saves what was there.
    if (!old || !sameInFile.encounter(old, changed)) dmSettings.changedSinceFile(changed.campaignId);
    this.list = [changed, ...this.list.filter((e) => e.id !== changed.id)];
    return this.write({ encounters: [changed] });
  }

  /** For a fight that doesn't say its campaign itself: its encounter's, else the open one. */
  private campaignOf(fight: Fight): string {
    return this.list.find((e) => e.id === fight.encounterId)?.campaignId ?? this.campaign?.id ?? '';
  }

  /** The encounters of one campaign, the newest changed first. */
  of(campaignId: string): Encounter[] {
    return this.list.filter((e) => e.campaignId === campaignId);
  }

  /** The sessions of one campaign, the newest first; without the page about it. */
  sessionsOf(campaignId: string): DmSession[] {
    return newestFirst(this.sessions.filter((s) => s.campaignId === campaignId && !isAbout(s)));
  }

  /** The page about a campaign, empty until something is written on it. */
  about(campaignId: string): DmSession {
    return this.sessions.find((s) => s.id === aboutId(campaignId)) ?? aboutPage(campaignId);
  }

  /** Opens a campaign: the Session and Encounters places show it from now on. */
  open(id: string): void {
    dmSettings.set({ openCampaign: id });
  }

  /** A new campaign, open right away. */
  addCampaign(name: string): Promise<boolean> {
    const campaign = newCampaign(name, new Date());
    this.campaigns = [...this.campaigns, campaign];
    this.open(campaign.id);
    return this.write({ campaigns: [campaign] });
  }

  /**
   * Changes a campaign, found by its id: a text box can save once more when another campaign is open or this one is
   * gone.
   */
  async changeCampaign(id: string, change: (campaign: DmCampaign) => DmCampaign): Promise<boolean> {
    const now = this.campaigns.find((c) => c.id === id);
    if (!now) return true;
    const changed = change($state.snapshot(now) as DmCampaign);
    if (!sameInFile.campaign(now, changed)) dmSettings.changedSinceFile(id);
    this.campaigns = this.campaigns.map((c) => (c.id === id ? changed : c));
    return this.write({ campaigns: [changed] });
  }

  /** A new session in the open campaign, with its first part. */
  addSession(title: string, partTitle: string): DmSession {
    const session = newSession(title, partTitle, new Date(), this.campaign!.id);
    this.sessions = [...this.sessions, session];
    dmSettings.changedSinceFile(session.campaignId);
    void this.write({ sessions: [session] });
    return session;
  }

  /**
   * Changes a session, or the page about a campaign, found by its id like a campaign (changeCampaign). The page about a
   * campaign is stored with the first change to it.
   */
  async changeSession(id: string, change: (session: DmSession) => DmSession): Promise<boolean> {
    const campaign = this.campaigns.find((c) => aboutId(c.id) === id);
    const now = this.sessions.find((s) => s.id === id) ?? (campaign && aboutPage(campaign.id));
    if (!now) return true;
    const changed = change($state.snapshot(now) as DmSession);
    if (!sameInFile.session(now, changed)) dmSettings.changedSinceFile(changed.campaignId);
    this.sessions = [...this.sessions.filter((s) => s.id !== id), changed];
    return this.write({ sessions: [changed] });
  }

  /** Deletes a session; the encounters planned in it stay. */
  removeSession(id: string): Promise<boolean> {
    const gone = this.sessions.find((s) => s.id === id);
    this.sessions = this.sessions.filter((s) => s.id !== id);
    if (gone) dmSettings.changedSinceFile(gone.campaignId);
    return this.write({ gone: { sessions: [id] } });
  }

  /** Deletes a campaign, its encounters and its sessions; a new, empty one takes the place of the last. */
  removeCampaign(id: string): Promise<boolean> {
    const encounters = this.of(id).map((e) => e.id);
    const sessions = this.sessions.filter((s) => s.campaignId === id).map((s) => s.id);
    const rest = this.campaigns.filter((c) => c.id !== id);
    const fresh = rest.length ? [] : [newCampaign('', new Date())];
    this.campaigns = [...rest, ...fresh];
    this.list = this.list.filter((e) => e.campaignId !== id);
    this.sessions = this.sessions.filter((s) => s.campaignId !== id);
    return this.write({ campaigns: fresh, gone: { campaigns: [id], encounters, sessions } });
  }

  /** The open campaign, and everything here, as plain copies. */
  here(): Pick<Here, 'open' | 'campaigns' | 'encounters' | 'sessions'> {
    return $state.snapshot({
      open: this.campaign!,
      campaigns: this.campaigns,
      encounters: this.list,
      sessions: this.sessions,
    }) as Pick<Here, 'open' | 'campaigns' | 'encounters' | 'sessions'>;
  }

  /** One thing of a loaded file changes its campaign, and the one it was in here before. */
  private changedBy<T extends { id: string }>(
    item: T,
    here: readonly T[],
    same: (a: T, b: T) => boolean,
    campaignOf: (item: T) => string,
  ): void {
    const old = here.find(({ id }) => id === item.id);
    if (old && same(old, item)) return;
    dmSettings.changedSinceFile(campaignOf(item));
    if (old) dmSettings.changedSinceFile(campaignOf(old));
  }

  /**
   * What a campaign file holds, added to what is here (joinedWith), keeping when each encounter was last changed. Its
   * campaign is open then.
   */
  async addFile(file: Pick<LoadedFile, 'campaign' | 'encounters' | 'sessions' | 'party'>): Promise<boolean> {
    if (!this.ready) await this.load();
    this.pastFirstEvening();
    // The fields are drawn afresh for the file. A text typed while it was read, saved only as its box goes away, would
    // write the list from before the file back.
    typing.flush();
    const { campaign, room, encounters, sessions } = joinedWith(file, this.here());
    // A file without a campaign goes into the one that is open, which then holds more than its own last file.
    const home = (one: { campaignId: string }) => one.campaignId;
    this.changedBy(campaign, this.campaigns, sameInFile.campaign, ({ id }) => id);
    encounters.forEach((one) => this.changedBy(one, this.list, sameInFile.encounter, home));
    sessions.forEach((one) => this.changedBy(one, this.sessions, sameInFile.session, home));
    const ids = new Set([...encounters, ...sessions].map((item) => item.id));
    this.campaigns = [...this.campaigns.filter((c) => c.id !== campaign.id && !room.includes(c.id)), campaign].sort(
      (a, b) => a.created.localeCompare(b.created),
    );
    this.list = [...encounters, ...this.list.filter((e) => !ids.has(e.id))].sort((a, b) =>
      b.changed.localeCompare(a.changed),
    );
    this.sessions = [...sessions, ...this.sessions.filter((s) => !ids.has(s.id))];
    this.open(campaign.id);
    this.loads += 1;
    return this.write({ campaigns: [campaign], encounters, sessions, gone: { campaigns: room } });
  }

  /**
   * Like save: the list changes at once, then the database. Reading the list back after the delete (as before) could
   * miss an encounter saved during that read and drop it from the list, the same race as load's.
   */
  remove(id: string): Promise<boolean> {
    const gone = this.list.find((e) => e.id === id);
    this.list = this.list.filter((e) => e.id !== id);
    if (gone) dmSettings.changedSinceFile(gone.campaignId);
    return this.write({ gone: { encounters: [id] } });
  }

  /**
   * The fight after a change. It shows at once and is written behind it: a turn must not wait on the database, and
   * the next change writes the whole fight again anyway. A fight that is over stays over: a number typed for someone
   * applies as its box goes away, and by then the fight may have ended, here or in another tab.
   */
  async setFight(fight: Fight): Promise<boolean> {
    if (this.over.has(fight.id)) return true;
    this.fightFromElsewhere = false;
    this.fight = fight;
    return this.write({ fight: $state.snapshot(fight) as Fight });
  }

  /**
   * Where the running fight's turns go from now on, kept with it (Fight.turnsAt). Not a turn of its own: which tab the
   * fight was last changed in, and so which one tells the players, stays as it is.
   */
  keepTurnsAt(at: number | null): Promise<boolean> {
    if (!this.fight) return Promise.resolve(true);
    this.fight = { ...this.fight, turnsAt: at };
    return this.write({ fight: $state.snapshot(this.fight) as Fight });
  }

  /** Another fight than the one so far, or none: the one so far is over. */
  private runs(fight: Fight | null): void {
    if (this.fight && this.fight.id !== fight?.id) this.over.add(this.fight.id);
    if (fight) this.over.delete(fight.id);
    this.fight = fight;
  }

  /**
   * The encounter of the running fight with the loot that stays there once the fight ends, or none when nothing does. Its
   * encounter can be deleted by then: the loot goes with the fight.
   */
  private leaving(open: (row: Loot) => boolean): Encounter[] {
    const fight = this.fight;
    const encounter = fight && this.list.find((e) => e.id === fight.encounterId);
    if (!encounter || !(encounter.left.length || fight.loot.some(open))) return [];
    return [this.inPlace(withLeft(encounter, fight, open))];
  }

  /**
   * An encounter with other loot left at it, as a plain copy to write. It stays in its place in the list: nobody changed
   * the encounter itself, and the one being prepared stays on top.
   */
  private inPlace(encounter: Encounter): Encounter {
    const kept = $state.snapshot(encounter) as Encounter;
    this.list = this.list.map((e) => (e.id === kept.id ? kept : e));
    return kept;
  }

  /** The loot that an encounter's fights left there, changed or cleared. */
  async setLeft(id: string, left: Encounter['left']): Promise<boolean> {
    const encounter = this.list.find((e) => e.id === id);
    return !encounter || this.write({ encounters: [this.inPlace({ ...encounter, left })] });
  }

  /** With a fight behind them, or a campaign brought along, someone knows their way: the first steps go for good. */
  private pastFirstEvening(): void {
    if (dmSettings.current.firstEvening !== 'done') dmSettings.set({ firstEvening: 'done' });
  }

  /** A new fight, in place of one still running. `open`: which loot of that one stays with its encounter (withLeft). */
  startFight(fight: Fight, open: (row: Loot) => boolean): Promise<boolean> {
    if (this.fight) this.pastFirstEvening();
    const encounters = this.leaving(open);
    this.fightFromElsewhere = false;
    this.runs(fight);
    return this.write({ encounters, fight: $state.snapshot(fight) as Fight });
  }

  endFight(open: (row: Loot) => boolean): Promise<boolean> {
    this.pastFirstEvening();
    const encounters = this.leaving(open);
    this.runs(null);
    return this.write({ encounters, fight: null });
  }

  /**
   * Changes the loot of a fight, by its id, wherever it is by now: a row can still be on its way to the Lager or to the
   * players when the fight ends.
   */
  async changeLoot(fight: string, change: LootChange): Promise<boolean> {
    if (this.fight?.id === fight) return this.setFight({ ...this.fight, loot: change(this.fight.loot) });
    const encounter = this.list.find((e) => e.left.some((row) => row.fight === fight));
    if (!encounter) return true;
    const mine = change(encounter.left.filter((row) => row.fight === fight));
    const left = encounter.left.map((row) => mine.find((one) => one.id === row.id) ?? row);
    return this.setLeft(encounter.id, left);
  }

  /** Waits until every change so far is in the database, those that couldn't be written before too; false when one isn't. */
  async stored(): Promise<boolean> {
    let written: Promise<unknown>;
    do {
      written = this.written;
      await written;
      await this.catchUp();
      // A turn can pass meanwhile.
    } while (written !== this.written);
    return this.unsaved.length === 0;
  }

  /** Runs work that sends loot rows, which count as on their way until it is done, whatever becomes of it. */
  async onTheWay<T>(rows: readonly string[], work: () => Promise<T>): Promise<T> {
    this.underway = [...this.underway, ...rows];
    try {
      return await safeReload.during(work());
    } finally {
      this.underway = this.underway.filter((id) => !rows.includes(id));
    }
  }
}

export const encounters = new EncountersState();
safeReload.asks(() => encounters.stored());
