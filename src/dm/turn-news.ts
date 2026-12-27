// What the fight says about "Your turn": which of the sync service's campaigns its turns go to, or why the players don't
// see them though they should. The sending itself is in fight-turns.svelte.ts.
import type { Campaign } from '../sync/api.ts';
import type { CampaignsStatus } from '../sync/campaigns.svelte.ts';
import type { TurnSent } from '../turns/turns.svelte.ts';
import { turnsOnFor, type TurnSettings } from './settings.ts';
import type { SyncPlace } from './sync-campaign.ts';

/**
 * Where the turns are meant to go, also while the service hasn't said yet that this player leads it; null where they are
 * switched off, or no campaign is known.
 */
export const turnTarget = (led: SyncPlace['led'], turns: TurnSettings): number | null =>
  typeof led === 'number' && turnsOnFor(turns, led) ? led : null;

export type TurnNews =
  /** They go to this campaign, by its name. */
  | { is: 'on'; campaign: string }
  /** Switched off, or nothing to say yet. */
  | { is: 'off' }
  /** A problem: several campaigns and nobody said which, no answer from the service, or it refused the turn. */
  | { is: 'ask' | 'offline' | 'refused' };

export interface TurnFacts {
  /** The campaign whose players would see the turns (SyncPlace.led); null while no fight runs. */
  led: SyncPlace['led'];
  turns: TurnSettings;
  /** The service's campaigns; null until it has answered. */
  list: readonly Campaign[] | null;
  status: CampaignsStatus;
  /** What became of the turn sent last. */
  sent: TurnSent | null;
}

export function turnNews({ led, turns, list, status, sent }: TurnFacts): TurnNews {
  if (led === 'ask') return { is: turns.on ? 'ask' : 'off' };
  const target = turnTarget(led, turns);
  if (list === null) {
    const unread = status === 'offline' || status === 'error';
    return { is: unread && (target !== null || turns.on) ? 'offline' : 'off' };
  }
  const campaign = list.find((one) => one.id === target && one.leads);
  if (!campaign) return { is: 'off' };
  if (sent === 'offline' || sent === 'refused') return { is: sent };
  return { is: 'on', campaign: campaign.name };
}
