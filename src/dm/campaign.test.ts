// The game master's campaigns: who is in an encounter, and names coming and going.
import { describe, expect, it } from 'vitest';
import {
  campaignName,
  isUntouched,
  newCampaign,
  partyOf,
  playersIn,
  withNames,
  withoutName,
  withPlayers,
} from './campaign.ts';
import { newEncounter } from './encounter.ts';
import { newSession } from './session.ts';

const NOW = new Date('2026-12-22T20:00:00Z');
const PARTY = ['Mira', 'Besk', 'Tolan'];

describe('who is in an encounter', () => {
  it('starts with everyone or with nobody, by the campaign', () => {
    expect(playersIn({ party: partyOf({ start: 'all' }) }, PARTY)).toEqual(PARTY);
    expect(playersIn({ party: partyOf({ start: 'none' }) }, PARTY)).toEqual([]);
  });

  it('switches single characters, back and forth', () => {
    const without = withPlayers(partyOf({ start: 'all' }), ['Besk'], false);
    expect(playersIn({ party: without }, PARTY)).toEqual(['Mira', 'Tolan']);
    expect(withPlayers(without, ['Besk'], true)).toEqual({ start: 'all', except: [] });
    // The same switch twice doesn't pile up.
    expect(withPlayers(without, ['Besk'], false)).toEqual(without);

    const only = withPlayers(partyOf({ start: 'none' }), ['Tolan', 'Mira'], true);
    expect(playersIn({ party: only }, PARTY)).toEqual(['Mira', 'Tolan']);
    expect(playersIn({ party: withPlayers(only, ['Mira'], false) }, PARTY)).toEqual(['Tolan']);
  });

  it('takes a character who joins later into the encounters that started with everyone', () => {
    const later = [...PARTY, 'Wick'];
    expect(playersIn({ party: withPlayers(partyOf({ start: 'all' }), ['Besk'], false) }, later)).toContain('Wick');
    expect(playersIn({ party: withPlayers(partyOf({ start: 'none' }), ['Besk'], true) }, later)).toEqual(['Besk']);
  });
});

describe('a campaign', () => {
  it('starts with everyone and shows a name of the app until it has its own', () => {
    const campaign = newCampaign('', NOW, ['Mira']);
    expect(campaign).toMatchObject({ name: '', party: ['Mira'], start: 'all', created: NOW.toISOString() });
    // "camp:" and a UUID. Matches "camp:0b6f2c1e-8d4a-4f3b-9c2d-1a2b3c4d5e6f"; doesn't match "enc:0b6f2c1e".
    // Try it: https://regex101.com/?regex=%5Ecamp%3A%5B0-9a-f-%5D%7B36%7D%24&testString=camp%3A0b6f2c1e-8d4a-4f3b-9c2d-1a2b3c4d5e6f
    expect(campaign.id).toMatch(/^camp:[0-9a-f-]{36}$/);
    expect(campaignName(campaign, { unnamedCampaign: 'My campaign' })).toBe('My campaign');
    expect(campaignName({ ...campaign, name: 'Bell' }, { unnamedCampaign: 'My campaign' })).toBe('Bell');
  });

  it('takes typed names once each, and lets one go', () => {
    const campaign = withNames(newCampaign('', NOW, ['Mira']), ' Besk, Mira ,, Tolan');
    expect(campaign.party).toEqual(PARTY);
    expect(withoutName(campaign, 'Besk').party).toEqual(['Mira', 'Tolan']);
  });

  it('is untouched only without a name, a party, a setting and encounters', () => {
    const campaign = newCampaign('', NOW);
    expect(isUntouched(campaign, [], [])).toBe(true);
    expect(isUntouched(campaign, [newEncounter('enc:1', 'Mill', NOW, { id: 'camp:x', start: 'all' })], [])).toBe(true);
    expect(isUntouched(campaign, [newEncounter('enc:1', 'Mill', NOW, campaign)], [])).toBe(false);
    expect(isUntouched(campaign, [], [newSession('One', 'Notes', NOW, campaign.id)])).toBe(false);
    expect(isUntouched({ ...campaign, name: 'Bell' }, [], [])).toBe(false);
    expect(isUntouched({ ...campaign, party: ['Mira'] }, [], [])).toBe(false);
    expect(isUntouched({ ...campaign, start: 'none' }, [], [])).toBe(false);
  });
});
