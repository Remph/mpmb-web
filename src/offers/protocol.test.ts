/* eslint-disable ts-patterns/no-magic-numbers -- rolls are the test data */
import { describe, expect, it } from 'vitest';
import { settle, type OfferReply } from './protocol.ts';

const reply = (player: string, answer: OfferReply['answer'], roll: number | null = null, rolling = false) => ({
  player,
  answer,
  roll,
  rolling,
});
const open = { state: 'open' } as const;
const rolling = { state: 'rolling' } as const;

describe('what an offer’s answers lead to', () => {
  it('waits while anyone asked has not answered', () => {
    expect(settle(open, [reply('Bram', 'want'), reply('Cora', null)]).state).toBe('open');
  });

  it('gives it to the only one who wants it, the Lager when nobody does, the game master when several do', () => {
    expect(settle(open, [reply('Bram', 'want'), reply('Cora', 'pass')])).toEqual({
      state: 'won',
      winner: 'Bram',
      nextRound: null,
    });
    expect(settle(open, [reply('Bram', 'pass'), reply('Cora', 'pass')]).state).toBe('lager');
    expect(settle(open, [reply('Bram', 'want'), reply('Cora', 'want')]).state).toBe('contested');
  });

  it('lets the highest roll win once everyone in the roll-off rolled, and the tied roll again', () => {
    const out = reply('Dana', 'pass', null, false);
    expect(settle(rolling, [reply('Bram', 'want', 12, true), reply('Cora', 'want', null, true), out]).state).toBe(
      'rolling',
    );
    expect(settle(rolling, [reply('Bram', 'want', 12, true), reply('Cora', 'want', 7, true), out])).toEqual({
      state: 'won',
      winner: 'Bram',
      nextRound: null,
    });
    expect(
      settle(rolling, [
        reply('Bram', 'want', 15, true),
        reply('Cora', 'want', 15, true),
        reply('Eskil', 'want', 3, true),
      ]),
    ).toEqual({ state: 'rolling', winner: null, nextRound: ['Bram', 'Cora'] });
  });

  it('gives it to the one left when the others who wanted it are gone, and to the Lager when all are', () => {
    const contested = { state: 'contested' } as const;
    expect(settle(contested, [reply('Bram', 'want'), reply('Cora', 'want')]).state).toBe('contested');
    expect(settle(contested, [reply('Bram', 'want'), reply('Dana', 'pass')])).toMatchObject({
      state: 'won',
      winner: 'Bram',
    });
    expect(settle(open, []).state).toBe('lager');
    expect(settle(rolling, [reply('Bram', 'want', null, true), reply('Dana', 'pass')])).toMatchObject({
      state: 'won',
      winner: 'Bram',
    });
    expect(settle(rolling, [reply('Dana', 'pass')]).state).toBe('lager');
  });

  it('leaves an offer that is decided as it is', () => {
    expect(settle({ state: 'won' }, [reply('Bram', 'want')]).state).toBe('won');
  });
});
