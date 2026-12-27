// "Your turn" on the players' devices, kept in step with the running fight for as long as the game master's area is open:
// whatever ends the fight or moves it to another campaign, on whichever page, has to reach the players who saw its turns.
import { untrack } from 'svelte';
import type { CampaignList } from '../sync/campaigns.svelte.ts';
import { TurnKeeper, type FightNow } from '../turns/keeper.ts';
import type { TurnSend } from '../turns/protocol.ts';
import type { TurnStore } from '../turns/turns.svelte.ts';
import { castFor, turnToSend } from '../turns/turns.ts';
import type { Fight } from './encounter.ts';
import { encounters } from './encounters.svelte.ts';
import { turnsOnFor } from './settings.ts';
import { dmSettings } from './settings.svelte.ts';
import { syncPlaceOf } from './sync-campaign.ts';
import { syncParty } from './sync-party.svelte.ts';

/** Where the fight's turns belong (FightNow.goes), by its campaign and the switch under "Who plays whom". */
function goesTo(fight: Fight, campaigns: CampaignList | null): number | null | undefined {
  const list = campaigns?.list ?? null;
  const { led } = syncPlaceOf(fight.campaignId, encounters.campaigns, dmSettings.current, list);
  if (typeof led === 'number') return turnsOnFor(dmSettings.current.turns, led) ? led : null;
  // Without the service's list nobody knows yet whether the player leads one.
  return list === null ? undefined : null;
}

/** The turn as "Who plays whom" shows it, for a campaign this player is known to lead; the service refuses any other. */
function turnFor(fight: Fight, campaign: number, campaigns: CampaignList | null): TurnSend | null {
  const seated = campaigns?.named(campaign);
  if (!seated?.leads) return null;
  // A new party name that is a player's name counts, a player who left the campaign doesn't (the service would refuse
  // the whole turn).
  const names = fight.order.filter((c) => c.kind === 'player').map((c) => c.name);
  const saved = dmSettings.current.turns.cast[String(campaign)] ?? {};
  return turnToSend(fight, castFor(names, seated.players, saved, syncParty.players(campaign)));
}

/**
 * Follows the running fight; called once, as the area opens. `shown`: whether the Fight page is open. Only there turns go
 * out: a fight left running last week must not call the players again because someone looks up a monster.
 */
export function followFight(turns: TurnStore, campaigns: () => CampaignList | null, shown: () => boolean): void {
  const keeper = new TurnKeeper(turns, (at) => void encounters.keepTurnsAt(at));
  $effect(() => {
    const { fight, fightFromElsewhere: elsewhere } = encounters;
    const goes = fight ? goesTo(fight, campaigns()) : null;
    const turn = fight && typeof goes === 'number' && shown() ? turnFor(fight, goes, campaigns()) : null;
    const now: FightNow = { fight, elsewhere, goes, turn };
    untrack(() => keeper.follow(now));
  });
}
