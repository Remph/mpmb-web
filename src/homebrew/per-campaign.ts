// House rules that differ per campaign: what the browser keeps when a player splits them, and which rules a character
// gets. The state on screen is in switches.svelte.ts.
import { HOUSE_RULES } from './rules.ts';
import type { HomebrewKey } from './rules.ts';

export type HomebrewSwitches = Record<HomebrewKey, boolean>;

/** Where a set of rules counts: in a campaign (its id at the sync service), or for characters that play in none. */
export type RulePlace = number | 'none';

export interface KnownCampaign {
  id: number;
  name: string;
}

export interface PerCampaign {
  /** Whether the player splits the rules. Their campaigns' rules stay when they turn it off. */
  split: boolean;
  /** The player whose campaigns these are; null until the service has listed any. */
  player: string | null;
  /** Their campaigns as the service last listed them, oldest first: the rules count without a connection too. */
  campaigns: KnownCampaign[];
  /** The rules by place. One without an entry has those for every character. */
  rules: Record<string, HomebrewSwitches>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function parsed(text: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

/** The switches in a stored value; unknown keys are dropped and missing ones are off. */
const switchesIn = (value: unknown): HomebrewSwitches =>
  Object.fromEntries(HOUSE_RULES.map(({ key }) => [key, isRecord(value) && value[key] === true])) as HomebrewSwitches;

/** Reads the stored rules for every character. */
export const parseSwitches = (text: string | null): HomebrewSwitches => switchesIn(parsed(text));

const isCampaign = (value: unknown): value is KnownCampaign =>
  isRecord(value) && typeof value['id'] === 'number' && typeof value['name'] === 'string';

/** Reads what is stored about the campaigns' rules; whatever isn't as the app writes it is left out. */
export function parsePerCampaign(text: string | null): PerCampaign {
  const { split, player, campaigns, rules } = parsed(text);
  return {
    split: split === true,
    player: typeof player === 'string' ? player : null,
    campaigns: Array.isArray(campaigns) ? campaigns.filter(isCampaign).map(({ id, name }) => ({ id, name })) : [],
    rules: isRecord(rules)
      ? Object.fromEntries(Object.entries(rules).map(([place, value]) => [place, switchesIn(value)]))
      : {},
  };
}

/**
 * Whose rules a character gets. One whose campaign was never chosen plays in the player's oldest, as with the Lager.
 * One in a campaign that isn't the player's (they left it) gets the rules for no campaign: those of a campaign without
 * a tab could be neither seen nor changed.
 */
export function placeOf(campaign: RulePlace | undefined, campaigns: readonly KnownCampaign[]): RulePlace {
  const place = campaign ?? campaigns[0]?.id ?? 'none';
  return campaigns.some((known) => known.id === place) ? place : 'none';
}

/** Splits the rules. A place that has none yet starts with those for every character, so nothing changes at that moment. */
export function splitRules(now: PerCampaign, everywhere: HomebrewSwitches): PerCampaign {
  const places: RulePlace[] = [...now.campaigns.map((campaign) => campaign.id), 'none'];
  return {
    ...now,
    split: true,
    rules: { ...Object.fromEntries(places.map((place) => [String(place), everywhere])), ...now.rules },
  };
}
