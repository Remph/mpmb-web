/* eslint-disable ts-patterns/no-magic-numbers -- the campaigns' ids and rounds are the test data */
import { describe, expect, it } from 'vitest';
import { TurnKeeper, type FightNow } from './keeper.ts';
import type { TurnSend } from './protocol.ts';

const ASHFALL = 1;
const MOONWELL = 2;
const turn = (round: number): TurnSend => ({ round, now: 'Bram', nowName: 'Wren', next: null, nextName: '' });

/** A game master's tab: what it sends, and the fight with where its turns go kept in it. */
function tab() {
  const calls: string[] = [];
  const now: FightNow = { fight: null, elsewhere: false, goes: null, turn: null };
  const keeper = new TurnKeeper(
    {
      send: async (campaign, fight, sent) => void calls.push(`${fight} round ${sent.round} to ${campaign}`),
      end: async (campaign) => void calls.push(`end ${campaign}`),
    },
    (at) => (now.fight = { ...now.fight!, turnsAt: at }),
  );
  /** What went out for this change, and where the fight's turns go afterwards. */
  const change = (by: Partial<FightNow>) => {
    Object.assign(now, by);
    keeper.follow(now);
    return { sent: calls.splice(0), at: now.fight?.turnsAt };
  };
  /** A fight begun in this campaign, its first turn sent. */
  const begun = (goes = ASHFALL) => {
    change({ fight: { id: 'mill', turnsAt: null }, goes, turn: turn(1) });
    return { change };
  };
  return { change, begun };
}

describe('TurnKeeper', () => {
  it('sends the turns, and keeps with the fight where they went', () => {
    const { change } = tab();
    expect(change({ fight: { id: 'mill', turnsAt: null }, goes: ASHFALL, turn: turn(1) })).toEqual({
      sent: ['mill round 1 to 1'],
      at: ASHFALL,
    });
    expect(change({ turn: turn(2) }).sent).toEqual(['mill round 2 to 1']);
    expect(change({ fight: null, goes: null, turn: null }).sent).toEqual(['end 1']);
  });

  it('ends them where they went when another fight begins in its place, on whatever page', () => {
    const { change } = tab().begun();
    change({ turn: null });
    const begins = change({ fight: { id: 'tower', turnsAt: null }, goes: MOONWELL });
    expect(begins).toEqual({ sent: ['end 1'], at: null });
    expect(change({ turn: turn(1) }).sent).toEqual(['tower round 1 to 2']);
  });

  it('ends them after a reload too, before the service said which campaigns there are', () => {
    const { change } = tab();
    expect(change({ fight: { id: 'mill', turnsAt: ASHFALL }, goes: undefined }).sent).toEqual([]);
    expect(change({ fight: null, goes: null }).sent).toEqual(['end 1']);
  });

  it('ends them when the fight belongs to no campaign on Sync any more, or is switched off', () => {
    const { change } = tab().begun();
    expect(change({ goes: null, turn: null })).toEqual({ sent: ['end 1'], at: null });
    // Nothing goes out after that, not at the end either.
    expect(change({ fight: null }).sent).toEqual([]);
  });

  it('moves them to another campaign, at once on the Fight page and else with the next visit', () => {
    const there = tab().begun().change;
    expect(there({ goes: MOONWELL })).toEqual({ sent: ['end 1', 'mill round 1 to 2'], at: MOONWELL });
    const { change } = tab().begun();
    change({ turn: null });
    expect(change({ goes: MOONWELL })).toEqual({ sent: ['end 1'], at: null });
    expect(change({ turn: turn(1) })).toEqual({ sent: ['mill round 1 to 2'], at: MOONWELL });
  });

  it('lets the bar be while nobody knows where the turns belong, and when that is where they are', () => {
    const { change } = tab().begun();
    expect(change({ goes: undefined, turn: null }).sent).toEqual([]);
    expect(change({ goes: ASHFALL }).sent).toEqual([]);
  });

  it('takes a fight stored without the campaign for one of where its turns belong', () => {
    const { change } = tab();
    expect(change({ fight: { id: 'mill', turnsAt: 'unknown' }, goes: ASHFALL }).sent).toEqual([]);
    expect(change({ fight: null, goes: null }).sent).toEqual(['end 1']);
    const off = tab().change;
    off({ fight: { id: 'mill', turnsAt: 'unknown' }, goes: null });
    expect(off({ fight: null }).sent).toEqual([]);
    const moved = tab().change;
    moved({ fight: { id: 'mill', turnsAt: 'unknown' }, goes: ASHFALL });
    expect(moved({ goes: MOONWELL })).toEqual({ sent: ['end 1'], at: null });
  });
});

describe('TurnKeeper beside another tab', () => {
  it('leaves the turns to the tab that changed the fight, whatever this one would do with them', () => {
    const { change } = tab();
    change({ fight: { id: 'mill', turnsAt: null }, elsewhere: true, goes: MOONWELL, turn: turn(1) });
    // The other tab read other settings: its turns go to another campaign, and stay there.
    expect(change({ fight: { id: 'mill', turnsAt: ASHFALL }, turn: turn(2) })).toEqual({ sent: [], at: ASHFALL });
  });

  it('doesn’t end the turns of a fight the other tab began in the same campaign', () => {
    const { change } = tab().begun();
    expect(change({ fight: { id: 'tower', turnsAt: null }, elsewhere: true }).sent).toEqual([]);
  });

  it('ends the turns of its own fight when the other tab began one in another campaign, perhaps without knowing', () => {
    const { change } = tab().begun();
    expect(change({ fight: { id: 'tower', turnsAt: MOONWELL }, elsewhere: true }).sent).toEqual(['end 1']);
  });

  it('says it too when the other tab ended the fight: what that one sent may have got lost', () => {
    const { change } = tab().begun();
    expect(change({ fight: null, elsewhere: true, goes: null, turn: null }).sent).toEqual(['end 1']);
  });
});
