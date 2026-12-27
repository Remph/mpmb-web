// What the fight says about "Your turn": which campaign its turns go to, or why not.
import { describe, expect, it } from 'vitest';
import type { Campaign } from '../sync/api.ts';
import { DEFAULT_SETTINGS, withTurnsOn } from './settings.ts';
import { turnNews, turnTarget, type TurnFacts } from './turn-news.ts';

const of = (id: number, name: string, leads = true): Campaign => ({
  id,
  name,
  group: 'Thursday group',
  gm: leads ? 'Anna' : 'Cora',
  leads,
  players: ['Bram'],
});
const never = DEFAULT_SETTINGS.turns;
const onForAshfall = withTurnsOn(never, 2, true);

/** The game master's fight in Ashfall, with "Your turn" on and its turn sent, but for what a test changes. */
const news = (facts: Partial<TurnFacts> = {}) =>
  turnNews({
    led: 2,
    turns: onForAshfall,
    list: [of(2, 'Ashfall'), of(3, 'Moonwell')],
    status: 'ready',
    sent: 'sent',
    ...facts,
  });

describe('where the turns go', () => {
  it('is the campaign the player leads, if it is switched on for it', () => {
    expect(turnTarget(2, onForAshfall)).toBe(2);
    expect(turnTarget(2, withTurnsOn(onForAshfall, 2, false))).toBeNull();
    expect(turnTarget(2, never)).toBeNull();
  });

  it('is also a campaign without a switch of its own, once any has it on', () => {
    expect(turnTarget(3, onForAshfall)).toBe(3);
    expect(turnTarget(3, withTurnsOn(onForAshfall, 3, false))).toBeNull();
  });

  it('is nowhere while nobody said which campaign it is, or the player leads none', () => {
    expect(turnTarget('ask', onForAshfall)).toBeNull();
    expect(turnTarget(null, onForAshfall)).toBeNull();
  });
});

describe('what the fight says about them', () => {
  it('names the campaign, also before the first turn is out and while one is on its way', () => {
    for (const sent of ['sent', 'sending', null] as const)
      expect(news({ sent })).toEqual({ is: 'on', campaign: 'Ashfall' });
  });

  it('is no problem while they are switched off, whatever became of an earlier turn', () => {
    for (const sent of ['sent', 'offline', 'refused', null] as const) {
      expect(news({ turns: never, sent })).toEqual({ is: 'off' });
      expect(news({ turns: withTurnsOn(onForAshfall, 2, false), sent })).toEqual({ is: 'off' });
    }
  });

  it('is no problem in a campaign that the player doesn’t lead', () => {
    expect(news({ led: null })).toEqual({ is: 'off' });
    expect(news({ list: [of(2, 'Ashfall', false)] })).toEqual({ is: 'off' });
    expect(news({ list: [] })).toEqual({ is: 'off' });
  });

  it('says that the turn didn’t arrive, or was refused', () => {
    expect(news({ sent: 'offline' })).toEqual({ is: 'offline' });
    expect(news({ sent: 'refused' })).toEqual({ is: 'refused' });
  });

  it('asks which campaign it is only if the turns are switched on', () => {
    expect(news({ led: 'ask' })).toEqual({ is: 'ask' });
    expect(news({ led: 'ask', turns: never })).toEqual({ is: 'off' });
  });

  it('says that the service doesn’t answer when it couldn’t even give the campaigns', () => {
    for (const status of ['offline', 'error'] as const) {
      expect(news({ list: null, status, sent: null })).toEqual({ is: 'offline' });
      // No campaign known without the list: they were meant to go somewhere all the same.
      expect(news({ list: null, status, led: null, sent: null })).toEqual({ is: 'offline' });
      expect(news({ list: null, status, turns: never, sent: null })).toEqual({ is: 'off' });
    }
  });

  it('has nothing to report while the campaigns are still being asked for', () => {
    expect(news({ list: null, status: 'loading', sent: null })).toEqual({ is: 'off' });
  });
});
