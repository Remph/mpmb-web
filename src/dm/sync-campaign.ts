// Which of the sync service's campaigns a fight belongs to. The loot, the hand-outs and "Your turn" all go there. The
// game master's own campaign says it: where it takes its characters from (its link), or what they answered when asked.
import type { Campaign } from '../sync/api.ts';
import type { DmSettings } from './settings.ts';
import type { DmCampaign } from './campaign.ts';

/** What a campaign here says about its campaign on Sync, each by the service's id. */
export interface SyncHint {
  /** "Take them from" in its party. */
  link: number | null;
  /** The game master's answer to "Which campaign is this?". */
  answer: number | null;
}

/**
 * A campaign's link and answer; the campaign can be gone while its fight still runs. With a single campaign here, the
 * one that "Your turn" was set up for before each had an answer of its own is that answer.
 */
export function hintOf(
  id: string | null,
  campaigns: readonly DmCampaign[],
  { syncCampaigns, turns }: Pick<DmSettings, 'syncCampaigns' | 'turns'>,
): SyncHint {
  const answer = id !== null && Object.hasOwn(syncCampaigns, id) ? syncCampaigns[id]! : null;
  return {
    link: campaigns.find((campaign) => campaign.id === id)?.sync?.id ?? null,
    answer: answer ?? (campaigns.length === 1 ? turns.campaign : null),
  };
}

/**
 * The fight's campaign on Sync: linked, answered, or the only one the player is in. 'ask': several, and nobody said.
 * null: in none, or not known yet (no list from the service). A link counts only while the player leads the campaign,
 * which is how it was made.
 */
export function syncCampaignOf({ link, answer }: SyncHint, list: readonly Campaign[] | null): number | 'ask' | null {
  if (list === null) return link ?? answer;
  if (list.some((campaign) => campaign.id === link && campaign.leads)) return link;
  if (list.some((campaign) => campaign.id === answer)) return answer;
  return list.length > 1 ? 'ask' : (list[0]?.id ?? null);
}

/**
 * The same for what only its game master can send (hand-outs, "Your turn"): null when the player doesn't lead the
 * fight's campaign. While nobody said which it is, the only one they lead is it.
 */
export function ledCampaignOf(hint: SyncHint, list: readonly Campaign[] | null): number | 'ask' | null {
  const at = syncCampaignOf(hint, list);
  if (list === null) return at;
  const led = list.filter((campaign) => campaign.leads);
  if (at === 'ask') return led.length > 1 ? 'ask' : (led[0]?.id ?? null);
  return led.some((campaign) => campaign.id === at) ? at : null;
}

/** Where the things of one of the game master's campaigns go on Sync. */
export interface SyncPlace {
  /** Whose Lager gets its loot (syncCampaignOf). */
  at: number | 'ask' | null;
  /** Whose players get its hand-outs and "Your turn" (ledCampaignOf). */
  led: number | 'ask' | null;
  /** It takes its characters from there: nothing to ask or change. */
  linked: boolean;
}

export function syncPlaceOf(
  id: string | null,
  campaigns: readonly DmCampaign[],
  settings: Pick<DmSettings, 'syncCampaigns' | 'turns'>,
  list: readonly Campaign[] | null,
): SyncPlace {
  const hint = hintOf(id, campaigns, settings);
  const at = syncCampaignOf(hint, list);
  return { at, led: ledCampaignOf(hint, list), linked: at !== null && at === hint.link };
}
