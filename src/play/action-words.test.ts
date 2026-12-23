import { describe, expect, it } from 'vitest';
import { actionPieces } from './action-words.ts';

const named = (text: string) => actionPieces(text).flatMap(({ text: word, kind }) => (kind ? [[word, kind]] : []));

describe('the words of a turn in a rules text', () => {
  it('finds each kind, in either spelling', () => {
    expect(named('As a Bonus Action, I heal. As a bonus action, I hide.')).toEqual([
      ['Bonus Action', 'bonus'],
      ['bonus action', 'bonus'],
    ]);
    expect(named('I can use my Reaction, or as an action')).toEqual([
      ['Reaction', 'reaction'],
      ['action', 'action'],
    ]);
    expect(named('As a Magic action, I can use 1 charge')).toEqual([['Magic action', 'action']]);
  });

  it('leaves an action alone that is not spent here', () => {
    expect(named('When I take the Attack action on my turn (no action)')).toEqual([]);
    expect(named('Creatures react to an interaction')).toEqual([]);
  });

  it('loses no letter of the text', () => {
    const text = 'As an Action or a Bonus Action, not as a Reaction.';
    expect(
      actionPieces(text)
        .map((piece) => piece.text)
        .join(''),
    ).toBe(text);
    expect(actionPieces('')).toEqual([]);
  });
});
