// "Anything new?": what an open page asks every few seconds, in one request (src/news/protocol.ts). The same answers
// as GET /offers and GET /turns, which pages from before this one still ask, and the version of the Lager on screen.
import { FIRST_CAMPAIGN, type News } from '../src/news/protocol.ts';
import { campaignOf, campaignParam } from './campaigns.ts';
import { lagerVersion } from './lager.ts';
import { listOffers } from './offers.ts';
import type { Context, Device } from './sync.ts';
import { myTurns } from './turns.ts';

/** GET /news[?lager=first|:campaign]; `lager` is the query's value, null without one. */
export async function news(context: Context, device: Device, lager: string | null): Promise<News> {
  const asked = lager === null || lager === FIRST_CAMPAIGN ? null : campaignParam(lager);
  const { offers } = await listOffers(context, device);
  const { turns } = await myTurns(context, device);
  if (lager === null) return { offers, turns };
  // Taken out of the campaign: an answer, not a refusal, which would take the hand-outs and turns with it.
  const campaign = await campaignOf(context, device, asked);
  return { offers, turns, lager: campaign === null ? null : await lagerVersion(context, campaign) };
}
