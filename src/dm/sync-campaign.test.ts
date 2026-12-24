// Which of the service's campaigns a fight belongs to: its loot, its hand-outs and "Your turn" go there.
import { describe, expect, it } from 'vitest';
import type { Campaign } from '../sync/api.ts';
import { newCampaign } from './campaign.ts';
import { DEFAULT_SETTINGS } from './settings.ts';
import { hintOf, ledCampaignOf, syncCampaignOf, syncPlaceOf } from './sync-campaign.ts';

const of = (id: number, name: string, leads: boolean): Campaign => ({
  id,
  name,
  group: 'Thursday group',
  gm: leads ? 'Anna' : 'Cora',
  leads,
  players: ['Bram'],
});
const table = of(1, 'Coras Table', false);
const ashfall = of(2, 'Ashfall', true);
const moonwell = of(3, 'Moonwell', true);
const none = { link: null, answer: null };

describe('the campaign on Sync that a fight belongs to', () => {
  it('is the one its campaign takes its characters from, whatever was answered before', () => {
    expect(syncCampaignOf({ link: 3, answer: 2 }, [table, ashfall, moonwell])).toBe(3);
  });

  it('is the one the game master answered with, or the only one there is', () => {
    expect(syncCampaignOf({ link: null, answer: 1 }, [table, ashfall])).toBe(1);
    expect(syncCampaignOf(none, [ashfall])).toBe(2);
  });

  it('has to be asked with several and no answer', () => {
    expect(syncCampaignOf(none, [table, ashfall])).toBe('ask');
    expect(ledCampaignOf(none, [ashfall, moonwell])).toBe('ask');
  });

  it('isn’t one this player no longer leads, or was taken out of', () => {
    const lost = { ...moonwell, leads: false };
    expect(syncCampaignOf({ link: 3, answer: null }, [ashfall, lost])).toBe('ask');
    expect(syncCampaignOf({ link: 3, answer: null }, [ashfall])).toBe(2);
    expect(syncCampaignOf({ link: null, answer: 9 }, [table, ashfall])).toBe('ask');
  });

  it('is known without the list only from the link or the answer', () => {
    expect(syncCampaignOf({ link: 3, answer: null }, null)).toBe(3);
    expect(syncCampaignOf({ link: null, answer: 2 }, null)).toBe(2);
    expect(syncCampaignOf(none, null)).toBeNull();
    expect(syncCampaignOf(none, [])).toBeNull();
  });
});

describe('the campaign that hand-outs and "Your turn" go to', () => {
  it('is the fight’s, if the player leads it', () => {
    expect(ledCampaignOf({ link: 3, answer: null }, [table, ashfall, moonwell])).toBe(3);
    expect(ledCampaignOf({ link: null, answer: 1 }, [table, ashfall])).toBeNull();
  });

  it('is the only one they lead when nobody said', () => {
    expect(ledCampaignOf(none, [table, ashfall])).toBe(2);
    expect(ledCampaignOf(none, [table])).toBeNull();
  });
});

describe('what a campaign here says about it', () => {
  const NOW = new Date('2026-12-22T20:00:00Z');
  const bell = newCampaign('The Drowned Bell', NOW);
  const mail = { ...newCampaign('The Night Mail', NOW), sync: { id: 3, name: 'Moonwell' } };
  const turns = { ...DEFAULT_SETTINGS.turns, on: true, campaign: 2 };

  it('is its link and the answer, each campaign its own', () => {
    const settings = { syncCampaigns: { [bell.id]: 1 }, turns };
    expect(hintOf(bell.id, [bell, mail], settings)).toEqual({ link: null, answer: 1 });
    expect(hintOf(mail.id, [bell, mail], settings)).toEqual({ link: 3, answer: null });
  });

  it('is the campaign "Your turn" was set up for, but only while there is one campaign here', () => {
    expect(hintOf(bell.id, [bell], { syncCampaigns: {}, turns })).toEqual({ link: null, answer: 2 });
    expect(hintOf(bell.id, [bell, mail], { syncCampaigns: {}, turns })).toEqual({ link: null, answer: null });
  });

  it('is the answer alone when the campaign was deleted while its fight runs', () => {
    expect(hintOf('camp:gone', [bell, mail], { syncCampaigns: { 'camp:gone': 1 }, turns })).toEqual({
      link: null,
      answer: 1,
    });
  });
});

describe('where the things of a campaign here go', () => {
  const mine = {
    ...newCampaign('The Drowned Bell', new Date('2026-12-22T20:00:00Z')),
    sync: { id: 3, name: 'Moonwell' },
  };
  const typed = newCampaign('The Night Mail', new Date('2026-12-22T21:00:00Z'));
  const place = (id: string | null, list: Campaign[] | null) =>
    syncPlaceOf(id, [mine, typed], { ...DEFAULT_SETTINGS, syncCampaigns: { [typed.id]: 1 } }, list);

  it('is the campaign its characters come from, or the one that was answered', () => {
    expect(place(mine.id, [table, moonwell])).toEqual({ at: 3, led: 3, linked: true });
    expect(place(typed.id, [table, moonwell])).toEqual({ at: 1, led: null, linked: false });
    expect(place(null, [])).toEqual({ at: null, led: null, linked: false });
  });
});
