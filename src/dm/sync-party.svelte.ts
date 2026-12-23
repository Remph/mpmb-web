// The characters of the sync service's campaigns that this game master leads: their names and who plays them, as the
// service last said. Kept in this browser, so the party is there without a connection too. In a place of its own and
// not in the campaigns or the settings: it changes by itself, and a tab that wrote those along with it would write an
// older state over what another tab just saved.
import { partyMembers, partyNames, type DmCampaign, type PartyMember } from './campaign.ts';
import { castFrom } from './file.ts';
import type { Campaign, CastMember } from '../sync/api.ts';

export const SYNC_PARTY_KEY = 'mpmb-web.dm-sync-party';

type Casts = Record<string, CastMember[]>;

function parseCasts(stored: string | null): Casts {
  try {
    const value: unknown = JSON.parse(stored ?? '{}');
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(Object.entries(value).map(([id, cast]) => [id, castFrom(cast)]));
  } catch {
    return {};
  }
}

function readStored(): Casts {
  try {
    return parseCasts(localStorage.getItem(SYNC_PARTY_KEY));
  } catch {
    return {};
  }
}

const NOBODY: CastMember[] = [];

class SyncParty {
  /** By the service's campaign id. */
  private casts: Casts = $state.raw(readStored());

  private put(change: Casts): void {
    // Over what is stored, not only over what this tab read when it opened: another tab may have heard more since.
    const next = { ...this.casts, ...readStored(), ...change };
    if (JSON.stringify(next) === JSON.stringify(this.casts)) return;
    this.casts = next;
    try {
      localStorage.setItem(SYNC_PARTY_KEY, JSON.stringify(next));
    } catch {
      // Not remembered, but it shows for this visit.
    }
  }

  /** Takes over what the service just said; campaigns it doesn't name characters for keep the last ones known. */
  take(list: readonly Campaign[]): void {
    this.put(Object.fromEntries(list.flatMap((c) => (c.characters ? [[c.id, castFrom(c.characters)]] : []))));
  }

  /** Names from a campaign file, for a campaign the service hasn't told this device about. */
  fill(id: number, cast: readonly CastMember[]): void {
    if (cast.length && !this.casts[String(id)]) this.put({ [id]: [...cast] });
  }

  cast(id: number | undefined): readonly CastMember[] {
    return (id === undefined ? undefined : this.casts[String(id)]) ?? NOBODY;
  }

  /** The campaign's party, from Sync and typed. */
  members(campaign: DmCampaign): PartyMember[] {
    return partyMembers(campaign, this.cast(campaign.sync?.id));
  }

  names(campaign: DmCampaign): string[] {
    return partyNames(campaign, this.cast(campaign.sync?.id));
  }

  /** Who plays whom in one of the service's campaigns: character to player; of two with one name, the party's. */
  players(id: number): Record<string, string> {
    // Of entries with the same key fromEntries keeps the last, and the party shows the first (partyMembers).
    return Object.fromEntries([...this.cast(id)].reverse().map(({ name, player }) => [name, player]));
  }
}

export const syncParty = new SyncParty();
