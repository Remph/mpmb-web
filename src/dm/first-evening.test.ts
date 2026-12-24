import { describe, expect, it } from 'vitest';
import { newCampaign } from './campaign.ts';
import { firstEveningOf, nextStep } from './first-evening.ts';

const empty = {
  campaigns: [newCampaign('', new Date())],
  encounters: [],
  sessions: [],
  fight: null,
  monsters: [],
};

describe('whether this is someone’s first evening', () => {
  it('is one while only the empty campaign everyone starts with is there', () => {
    expect(firstEveningOf(empty)).toBe('steps');
  });

  it.each([
    ['a named campaign', { campaigns: [newCampaign('Ashfall', new Date())] }],
    ['a party', { campaigns: [newCampaign('', new Date(), ['Mira'])] }],
    ['a party from Sync', { campaigns: [{ ...newCampaign('', new Date()), sync: { id: 1, name: 'Ashfall' } }] }],
    ['two campaigns', { campaigns: [newCampaign('', new Date()), newCampaign('', new Date())] }],
    ['an encounter', { encounters: [{}] }],
    ['something written', { sessions: [{}] }],
    ['a running fight', { fight: {} }],
    ['a monster of their own', { monsters: [{}] }],
  ])('is none with %s', (_what, held) => {
    expect(firstEveningOf({ ...empty, ...held })).toBe('done');
  });
});

describe('the step that comes next', () => {
  it('goes from the party over the encounter to the table', () => {
    expect(nextStep([], false)).toBe(1);
    expect(nextStep(['Mira'], false)).toBe(2);
    expect(nextStep(['Mira'], true)).toBe(3);
  });

  it('doesn’t go back to the party for a fight without players', () => {
    expect(nextStep([], true)).toBe(3);
  });
});
