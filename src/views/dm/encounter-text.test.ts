import { expect, it } from 'vitest';
import type { Monster } from '../../dm/monster.ts';
import { encounterText, monstersText } from './encounter-text.ts';

const NAMES: Record<string, string> = { bandit: 'Bandit', captain: 'Bandit Captain' };
const find = (id: string) => (NAMES[id] ? ({ id, name: NAMES[id] } as Monster) : undefined);
const FOUR = 4;
const monsters = [
  { monsterId: 'bandit', count: FOUR },
  { monsterId: 'captain', count: 1 },
  { monsterId: 'deleted', count: 1 },
];

it('names the monsters, without one that was deleted', () => {
  expect(monstersText({ monsters }, find)).toBe('4 × Bandit, Bandit Captain');
});

it('tells encounters without a name apart by their monsters, whichever language they were made in', () => {
  expect(encounterText({ name: 'The mill', monsters }, find)).toBe('The mill');
  expect(encounterText({ name: 'New encounter', monsters }, find)).toBe('New encounter · 4 × Bandit, Bandit Captain');
  expect(encounterText({ name: 'Neue Begegnung', monsters }, find)).toContain('Neue Begegnung · 4 × Bandit');
  expect(encounterText({ name: 'New encounter', monsters: [] }, find)).toBe('New encounter');
});
