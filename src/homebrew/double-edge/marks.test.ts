import { expect, test } from 'vitest';
import { marksInPlay } from './marks.ts';

const kept = {
  doubleEdges: { Att: 'adv', Ste: 'dis' },
  weaponEdges: { Halberd: { edge: 'dis', double: true }, Longbow: { edge: '' } },
} as const;

test('double marks count while the rule is on', () => {
  expect(marksInPlay(true, kept)).toEqual({ doubles: kept.doubleEdges, weapons: kept.weaponEdges });
  expect(marksInPlay(true, undefined)).toEqual({ doubles: {}, weapons: {} });
});

test('off, a weapon keeps its own mark as a plain one', () => {
  expect(marksInPlay(false, kept)).toEqual({
    doubles: {},
    weapons: { Halberd: { edge: 'dis' }, Longbow: { edge: '' } },
  });
  expect(kept.weaponEdges.Halberd.double).toBe(true);
});
