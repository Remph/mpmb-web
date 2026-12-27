/* eslint-disable ts-patterns/no-magic-numbers -- rounds, turns and hit points are the test data */
import { describe, expect, it } from 'vitest';
import type { Combatant, Fight } from '../dm/encounter.ts';
import { TURN_LIMITS } from './protocol.ts';
import { castFor, NOBODY, turnToSend } from './turns.ts';

const one = (key: string, kind: Combatant['kind'], name: string, hp: number | null = null): Combatant => ({
  key,
  kind,
  name,
  monsterId: kind === 'player' ? null : 'goblin',
  initiative: 10,
  hp,
  maxHp: hp,
  conditions: [],
  used: {},
  phases: [],
});

const fight = (turn: number, order: Combatant[]): Fight => ({
  id: 'f',
  encounterId: null,
  campaignId: '',
  turnsAt: null,
  name: 'Ambush',
  round: 3,
  turn,
  order,
  escorted: [],
  carried: [],
  loot: [],
  terrain: [],
  reminders: [],
  history: [],
});

const order = [
  one('p:Wren', 'player', 'Wren'),
  one('m:goblin:1', 'monster', 'Goblin Boss', 12),
  one('m:goblin:2', 'monster', 'Goblin 2', 0),
  one('p:Ysolde', 'player', 'Ysolde'),
  one('p:Pip', 'player', 'Pip'),
];
const cast = { Wren: 'Bram', Ysolde: 'Cora', Pip: '' };

describe('turnToSend', () => {
  it('names the player whose character has the turn and the one who is next', () => {
    expect(turnToSend(fight(0, order), cast)).toEqual({
      round: 3,
      now: 'Bram',
      nowName: 'Wren',
      next: null,
      nextName: 'Goblin Boss',
    });
  });

  it('skips the fallen for who is next, and tells nobody on a monster’s turn', () => {
    expect(turnToSend(fight(1, order), cast)).toEqual({
      round: 3,
      now: null,
      nowName: 'Goblin Boss',
      next: 'Cora',
      nextName: 'Ysolde',
    });
  });

  it('sends nobody for a party name nobody plays, or one the cast doesn’t know', () => {
    expect(turnToSend(fight(4, order), cast)).toMatchObject({ now: null, nowName: 'Pip', next: 'Bram' });
    expect(turnToSend(fight(0, order), {})).toMatchObject({ now: null, next: null });
    expect(turnToSend(fight(0, [one('p:constructor', 'player', 'constructor')]), {}).now).toBeNull();
  });

  it('cuts a name the service would refuse for its length', () => {
    const long = [one('m:long', 'monster', 'x'.repeat(200)), order[0]!];
    expect(turnToSend(fight(0, long), cast)).toMatchObject({ nowName: 'x'.repeat(TURN_LIMITS.name), next: 'Bram' });
  });

  it('has nobody next in a fight of one', () => {
    expect(turnToSend(fight(0, [order[0]!]), cast)).toMatchObject({ now: 'Bram', next: null, nextName: '' });
  });
});

describe('castFor', () => {
  it('keeps what was saved, guesses a player of the same name, and leaves the rest to nobody', () => {
    expect(castFor(['Wren', 'bram', 'Pip'], ['Bram', 'Cora'], { Wren: 'Cora' })).toEqual({
      Wren: 'Cora',
      bram: 'Bram',
      Pip: '',
    });
  });

  it('gives a character from Sync to its player, unless the game master said otherwise', () => {
    const known = { Wren: 'Bram', Pip: 'Cora', Moss: 'Eskil' };
    expect(castFor(['Wren', 'Pip', 'Moss'], ['Bram', 'Cora'], { Pip: NOBODY }, known)).toEqual({
      Wren: 'Bram',
      Pip: '',
      Moss: '',
    });
  });

  it('drops a saved player who left the campaign, and keeps a saved nobody', () => {
    expect(castFor(['Wren', 'Cora'], ['Bram', 'Cora'], { Wren: 'Eskil', Cora: NOBODY })).toEqual({
      Wren: '',
      Cora: '',
    });
  });

  it('fills a name in once Sync knows its player, where nobody was only never picked', () => {
    expect(castFor(['Wren'], ['Bram'], { Wren: '' }, { Wren: 'Bram' })).toEqual({ Wren: 'Bram' });
  });
});
