// The game master's campaigns: who is in an encounter, and names coming and going.
import { describe, expect, it } from 'vitest';
import {
  campaignName,
  isUntouched,
  newCampaign,
  partyMembers,
  partyNames,
  partyOf,
  playersIn,
  withNames,
  withOut,
  withoutName,
  withPlayers,
  withSync,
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

describe('characters from Sync', () => {
  const CAST = [
    { name: 'Wren', player: 'Bram' },
    { name: 'Pip', player: 'Cora' },
    { name: 'Wren', player: 'Dana' },
  ];
  const typed = newCampaign('Ashfall', NOW, ['Mira', 'Pip']);
  const linked = withSync(typed, { id: 3, name: 'Ashfall' });

  it('come before the typed names, each name once', () => {
    expect(partyMembers(linked, CAST)).toEqual([
      { name: 'Wren', player: 'Bram', out: false },
      { name: 'Pip', player: 'Cora', out: false },
      { name: 'Mira', player: null, out: false },
    ]);
    expect(partyNames(linked, CAST)).toEqual(['Wren', 'Pip', 'Mira']);
    // A name typed in earlier is still there when the character goes.
    expect(partyNames(linked, [])).toEqual(['Mira', 'Pip']);
    expect(partyNames(typed, CAST)).toEqual(['Mira', 'Pip']);
  });

  it('can be taken out and brought back, or typed in again', () => {
    const without = withOut(linked, 'Wren', true);
    expect(partyNames(without, CAST)).toEqual(['Pip', 'Mira']);
    expect(partyMembers(without, CAST)[0]).toEqual({ name: 'Wren', player: 'Bram', out: true });
    expect(partyNames(withOut(without, 'Wren', false), CAST)).toContain('Wren');
    expect(partyNames(withNames(without, 'Wren'), CAST)).toContain('Wren');
    // A typed name isn't hidden by a character of that name who was taken out and has left since.
    expect(partyNames(withOut(linked, 'Pip', true), CAST)).toEqual(['Wren', 'Mira']);
    expect(partyNames(withOut(linked, 'Pip', true), [])).toEqual(['Mira', 'Pip']);
  });

  it('go with the link, and nothing of it is left behind', () => {
    expect(withSync(withOut(linked, 'Wren', true), null)).toEqual(typed);
    expect(withSync(withOut(linked, 'Wren', true), { id: 4, name: 'Salt Road' })).not.toHaveProperty('out');
    expect(isUntouched(withSync(newCampaign('', NOW), { id: 3, name: 'Ashfall' }), [], [])).toBe(false);
  });
});
