// The first evening: someone new to the game master's area finds three steps in the Session place until their first
// fight is over (FirstSteps.svelte). Whoever had anything here before the steps existed never sees them.
import type { DmCampaign } from './campaign.ts';

/** Shown, or over for good; null while nobody looked yet whether this device has campaigns. */
export type FirstEvening = 'steps' | 'done' | null;

/** What the area holds on this device. A campaign is there from the start, so only what is in it counts. */
interface Held {
  campaigns: readonly Pick<DmCampaign, 'name' | 'party' | 'sync'>[];
  encounters: readonly unknown[];
  sessions: readonly unknown[];
  fight: unknown;
  monsters: readonly unknown[];
}

export const firstEveningOf = ({ campaigns, encounters, sessions, fight, monsters }: Held): 'steps' | 'done' => {
  const used = campaigns.some(({ name, party, sync }) => name || party.length || sync);
  const more = campaigns.length > 1 || encounters.length || sessions.length || monsters.length;
  return used || more || fight ? 'done' : 'steps';
};

/** Which of the three steps is next: name the party, prepare an encounter, or go to the table with it. */
export const nextStep = (party: readonly string[], ready: boolean): 1 | 2 | 3 => {
  if (ready) return 3;
  return party.length ? 2 : 1;
};
