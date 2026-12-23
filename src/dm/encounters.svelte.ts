// The campaigns, their encounters and sessions and the running fight as the area's state, kept in step with the database
// (store.ts) on every change. One state for all of them: a campaign and what belongs to it are written together. Like
// the own monsters (own.svelte.ts): read when the area opens, a failure remembered and shown, the database opened
// afresh on the next try.
import { isUntouched, newCampaign, withNames, type DmCampaign } from './campaign.ts';
import { encounterOf, fightOf, type Encounter, type Fight } from './encounter.ts';
import type { LoadedFile } from './file.ts';
import { aboutId, aboutPage, isAbout, newestFirst, newSession, type DmSession } from './session.ts';
import { dmSettings } from './settings.svelte.ts';
import { DmStore, type CampaignChange } from './store.ts';
import { typing } from '../typed.svelte.ts';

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
  /** False until the first read is done, so nothing flashes "no fight running" on a reload. */
  ready = $state(false);
  failed = $state(false);
  /**
   * Counts the campaign files loaded. The open encounter's and campaign's fields are keyed on it: they keep their own
   * copies of names and notes, which a file replacing them would otherwise leave stale (and the next blur would write
   * them back over the file's).
   */
  loads = $state(0);
  /** Counts the changes made here, for load() (not shown anywhere, so not state). */
  private changes = 0;
  /** Settles when every change's write so far is done, failed or not. */
  private written: Promise<unknown> = Promise.resolve();
  private store: Promise<DmStore> | null = null;
  /** The first campaign as made here, with the party typed in before campaigns had their own. */
  private made: DmCampaign | null = null;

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
   * have no campaign of their own. Only once a campaign holds the names may the settings let go of them.
   */
  private async settle(store: DmStore): Promise<void> {
    if ((await store.settle(this.first())) && dmSettings.current.party.length) dmSettings.set({ party: [] });
  }

  /** Runs a change against the database; false (and remembered) when it fails. */
  private async run(change: (store: DmStore) => Promise<void>): Promise<boolean> {
    try {
      await change(await this.database());
      this.failed = false;
      return true;
    } catch {
      this.store = null;
      this.failed = true;
      return false;
    }
  }

  /** A change: counted, and its write is waited for by a read that runs at the same time (load). */
  private change(write: (store: DmStore) => Promise<void>): Promise<boolean> {
    this.changes += 1;
    const done = this.run(write);
    this.written = Promise.all([this.written, done]);
    return done;
  }

  private write(change: CampaignChange): Promise<boolean> {
    return this.change((store) => store.change(change));
  }

  /**
   * Reads the campaigns, the encounters and the fight; called each time the area opens. A change made meanwhile (a
   * quick "+ New" while the database still opens) must not be undone by it: the read starts only after the writes of
   * the changes so far, and runs again when another change comes during it. Without that the read put back the list
   * from before the new encounter, whose page then said "not found".
   */
  async load(): Promise<void> {
    const read = await this.run(async (store) => {
      let seen: number;
      let campaigns: DmCampaign[];
      let list: Encounter[];
      let sessions: DmSession[];
      let fight: Fight | null;
      do {
        seen = this.changes;
        await this.written;
        await this.settle(store);
        campaigns = await store.campaigns();
        list = (await store.encounters()).map(encounterOf);
        sessions = await store.sessions();
        fight = await store.fight();
      } while (seen !== this.changes);
      this.campaigns = campaigns;
      this.list = list;
      this.sessions = sessions;
      this.fight = fight && fightOf(fight);
    });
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
    this.list = [changed, ...this.list.filter((e) => e.id !== changed.id)];
    return this.write({ encounters: [changed] });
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
    this.campaigns = this.campaigns.map((c) => (c.id === id ? changed : c));
    return this.write({ campaigns: [changed] });
  }

  /** A new session in the open campaign, with its first part. */
  addSession(title: string, partTitle: string): DmSession {
    const session = newSession(title, partTitle, new Date(), this.campaign!.id);
    this.sessions = [...this.sessions, session];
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
    this.sessions = [...this.sessions.filter((s) => s.id !== id), changed];
    return this.write({ sessions: [changed] });
  }

  /** Deletes a session; the encounters planned in it stay. */
  removeSession(id: string): Promise<boolean> {
    this.sessions = this.sessions.filter((s) => s.id !== id);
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

  /**
   * What a campaign file holds, added to what is here, keeping when each encounter was last changed. A file with its
   * campaign adds or replaces that one and opens it; the empty campaign of a first visit makes room for it. An older
   * file has no campaign: its encounters and names go into the open one, but an encounter that is here already stays
   * in its campaign, with who is in it. So do the sessions of a file whose campaign can't be read.
   */
  async addFile(file: Pick<LoadedFile, 'campaign' | 'encounters' | 'sessions' | 'party'>): Promise<boolean> {
    if (!this.ready) await this.load();
    // The fields are drawn afresh for the file. A text typed while it was read, saved only as its box goes away, would
    // write the list from before the file back.
    typing.flush();
    const open = this.campaign!;
    const names = file.party ?? [];
    const campaign = file.campaign ?? withNames($state.snapshot(open) as DmCampaign, names.join(','));
    const room =
      file.campaign && open.id !== campaign.id && isUntouched(open, this.list, this.sessions) ? [open.id] : [];
    const encounters = file.encounters.map((encounter): Encounter => {
      if (file.campaign) return { ...encounter, campaignId: campaign.id };
      const here = $state.snapshot(this.list.find((e) => e.id === encounter.id)) as Encounter | undefined;
      return { ...encounter, campaignId: here?.campaignId ?? campaign.id, party: here?.party ?? encounter.party };
    });
    const sessions = file.sessions.map((session): DmSession => {
      const here = file.campaign ? undefined : this.sessions.find((s) => s.id === session.id);
      return { ...session, campaignId: here?.campaignId ?? campaign.id };
    });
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
    this.list = this.list.filter((e) => e.id !== id);
    return this.write({ gone: { encounters: [id] } });
  }

  /**
   * The fight after a change. It shows at once and is written behind it: a turn must not wait on the database, and
   * the next change writes the whole fight again anyway.
   */
  setFight(fight: Fight): Promise<boolean> {
    this.fight = fight;
    return this.change((store) => store.putFight($state.snapshot(fight) as Fight));
  }

  endFight(): Promise<boolean> {
    this.fight = null;
    return this.change((store) => store.endFight());
  }
}

export const encounters = new EncountersState();
