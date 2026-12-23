// The game master's campaigns on this device: a name, a party and how a new encounter starts. A one shot is a campaign
// like any other. Not the sync service's campaigns (src/sync/campaigns.svelte.ts), which have accounts, a Lager and
// numbers for ids: those say who gets hand-outs and "Your turn", these say what the game master prepares.
import { partyFrom, type Encounter } from './encounter.ts';
import type { DmSession } from './session.ts';
import type { CastMember } from '../sync/api.ts';

/** A new encounter starts with the whole party in it, or with nobody. */
export type PartyStart = 'all' | 'none';

export interface DmCampaign {
  /** "camp:" and a random UUID. */
  id: string;
  /** Empty until the game master gives it one: the screens then say "My campaign" in the language on screen. */
  name: string;
  /** The characters' names typed in by the game master. Those from Sync aren't in here (partyMembers). */
  party: string[];
  /**
   * The sync service's campaign that the party's characters come from, next to the typed names; none for a party of
   * typed names only. The name is for when the service can't be asked.
   */
  sync?: SyncLink;
  /** Characters from Sync the game master took out of the party, by name. */
  out?: string[];
  start: PartyStart;
  /** When it was made (ISO): the campaigns are listed in this order. */
  created: string;
}

export interface SyncLink {
  id: number;
  name: string;
}

/** One character of a party: typed in (player is null), or from Sync. */
export interface PartyMember {
  name: string;
  player: string | null;
  /** From Sync, but taken out of the party. */
  out: boolean;
}

/**
 * Who is in an encounter: how it started, and who was switched the other way since. Kept as the exceptions and not as
 * a list of names, so a character who joins the campaign later is in every encounter that started with everyone, and
 * out of those that started with nobody.
 */
export interface EncounterParty {
  start: PartyStart;
  except: string[];
}

export const newCampaign = (name: string, now: Date, party: readonly string[] = []): DmCampaign => ({
  id: `camp:${crypto.randomUUID()}`,
  name,
  party: [...party],
  start: 'all',
  created: now.toISOString(),
});

/** The campaign's name as the screens show it. */
export const campaignName = (campaign: DmCampaign | undefined, d: { unnamedCampaign: string }): string =>
  campaign?.name || d.unnamedCampaign;

/** How an encounter of a campaign starts; later changes to the campaign's setting leave the encounter alone. */
export const partyOf = (campaign: Pick<DmCampaign, 'start'>): EncounterParty => ({ start: campaign.start, except: [] });

export const isIn = (party: EncounterParty, name: string): boolean =>
  party.except.includes(name) ? party.start === 'none' : party.start === 'all';

/** The names of the campaign's party who are in the encounter, in the party's order. */
export const playersIn = (encounter: Pick<Encounter, 'party'>, party: readonly string[]): string[] =>
  party.filter((name) => isIn(encounter.party, name));

/** The encounter's party with these names switched in or out. */
export function withPlayers(party: EncounterParty, names: readonly string[], on: boolean): EncounterParty {
  const rest = party.except.filter((name) => !names.includes(name));
  const asStarted = on === (party.start === 'all');
  return { ...party, except: asStarted ? rest : [...rest, ...names] };
}

/**
 * The party's list, each name once: the characters from Sync, then the typed names. A name that is both is the one from
 * Sync.
 */
export function partyMembers(campaign: DmCampaign, cast: readonly CastMember[]): PartyMember[] {
  const fromSync = campaign.sync ? cast.filter(({ name }, at) => cast.findIndex((c) => c.name === name) === at) : [];
  return [
    ...fromSync.map(({ name, player }) => ({ name, player, out: campaign.out?.includes(name) ?? false })),
    ...campaign.party
      .filter((name) => !fromSync.some((c) => c.name === name))
      .map((name) => ({ name, player: null, out: false })),
  ];
}

/** The names of everyone in the party. */
export const partyNames = (campaign: DmCampaign, cast: readonly CastMember[]): string[] =>
  partyMembers(campaign, cast)
    .filter((member) => !member.out)
    .map((member) => member.name);

/** The campaign with its characters from one of the sync service's campaigns, or with typed names only (null). */
export function withSync(campaign: DmCampaign, link: SyncLink | null): DmCampaign {
  const { sync: _sync, out: _out, ...rest } = campaign;
  return link ? { ...rest, sync: { id: link.id, name: link.name } } : rest;
}

/** The campaign with a character from Sync taken out of its party, or back in it. */
export function withOut(campaign: DmCampaign, name: string, out: boolean): DmCampaign {
  const others = (campaign.out ?? []).filter((other) => other !== name);
  return { ...campaign, out: out ? [...others, name] : others };
}

/** The campaign with the names typed ("Mira, Besk") added to its party, each once. */
export function withNames(campaign: DmCampaign, typed: string): DmCampaign {
  const names = partyFrom(typed);
  return {
    ...campaign,
    party: [...new Set([...campaign.party, ...names])],
    // Typed again after it was taken out: it is wanted after all.
    ...(campaign.out ? { out: campaign.out.filter((name) => !names.includes(name)) } : {}),
  };
}

export const withoutName = (campaign: DmCampaign, name: string): DmCampaign => ({
  ...campaign,
  party: campaign.party.filter((other) => other !== name),
});

/** A campaign as it is made for a first visit, with nothing put into it. */
export const isUntouched = (
  campaign: DmCampaign,
  encounters: readonly Encounter[],
  sessions: readonly DmSession[],
): boolean =>
  !campaign.name &&
  !campaign.party.length &&
  !campaign.sync &&
  campaign.start === 'all' &&
  ![...encounters, ...sessions].some((item) => item.campaignId === campaign.id);
