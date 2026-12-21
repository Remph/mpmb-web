import { describe, expect, it } from 'vitest';
import { MINUS } from '../signed.ts';
import { ui } from '../texts/both.ts';
import type { FieldViews } from '../worker/views.ts';
import { effectSummary } from './effect-text.ts';
import { newEffect } from './effects.ts';

/** A metric sheet: MPMB's unit field is all the summary reads. */
const METRIC: FieldViews = { 'Unit System': { type: 'Tx', value: 'metric', flags: 0, widgets: [], style: {} } };

describe('effectSummary', () => {
  it('writes a negative change with the real minus sign, like every other number in the app', () => {
    const bane = { ...newEffect('a', 'Bane'), hit: -1, damage: -2, acAbility: 'Int' as const, acNumber: -1, speed: -1 };
    expect(effectSummary(bane, METRIC, ui.en)).toBe(
      `Bane: to hit ${MINUS}1, damage ${MINUS}2, AC +INT${MINUS}1, speed ${MINUS}1.5 m`,
    );
    expect(effectSummary(bane, METRIC, ui.de)).toContain(`Bewegungsrate ${MINUS}1,5 m`);
  });

  it('writes a plus before a bonus', () => {
    const bless = { ...newEffect('b', 'Bless'), hit: 2, acNumber: 1 };
    expect(effectSummary(bless, METRIC, ui.en)).toBe('Bless: to hit +2, AC +1');
  });
});
