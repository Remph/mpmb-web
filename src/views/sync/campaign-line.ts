// The line under a campaign's name: who leads it and in which group. Shared by the Campaign window and the window
// an invite link opens.
import { fill, type Texts } from '../../i18n.ts';
import type { Campaign } from '../../sync/api.ts';

export function campaignLine(campaign: Campaign, t: Texts): string {
  if (campaign.leads) return fill(t.campaignYouLead, { group: campaign.group });
  if (!campaign.gm) return campaign.group;
  return fill(t.campaignGm, { gm: campaign.gm, group: campaign.group });
}
