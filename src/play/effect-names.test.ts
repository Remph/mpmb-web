// The names the Effects window offers for a new effect: read from the rows MPMB and add-on scripts mark as a start.
import { describe, expect, it } from 'vitest';
import type { FieldViews } from '../worker/views.ts';
import { MAX_NAME } from './effects.ts';
import { namesToStart } from './effect-names.ts';

const sheet = (values: Record<string, string>): FieldViews =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }])) as unknown as FieldViews;

describe('namesToStart', () => {
  it("offers what a row starts, however MPMB words it, in the sheet's order", () => {
    const fields = sheet({
      'Action 1': 'Attack / Magic',
      'Action 2': 'Cloak of Shadows (start)',
      'Bonus Action 1': 'Rage (start/extend)',
      'Bonus Action 2': 'Made-up Stance (Start)',
      'Bonus Action 3': 'Boots of Speed (start/stop)',
      'Reaction 1': 'Opportunity Attack',
    });
    expect(namesToStart(fields, [])).toEqual(['Cloak of Shadows', 'Rage', 'Made-up Stance', 'Boots of Speed']);
  });

  it('leaves out rows that end something or do it once', () => {
    const fields = sheet({
      'Bonus Action 1': 'Rage (end)',
      'Bonus Action 2': 'Lay on Hands',
      'Bonus Action 3': 'Engine (restart)',
      'Bonus Action 4': 'Star Map (Starlight)',
    });
    expect(namesToStart(fields, [])).toEqual([]);
  });

  it('leaves out names an effect has, and gives each name once', () => {
    const fields = sheet({
      'Action 1': 'Rage (start)',
      'Bonus Action 1': 'Rage (start/extend)',
      'Bonus Action 2': 'Made-up Stance (start)',
    });
    expect(namesToStart(fields, [])).toEqual(['Rage', 'Made-up Stance']);
    expect(namesToStart(fields, [' rage ', ''])).toEqual(['Made-up Stance']);
  });

  it("keeps a name to an effect's longest", () => {
    const long = 'Very '.repeat(MAX_NAME);
    expect(namesToStart(sheet({ 'Action 1': `${long} (start)` }), [])[0]?.length).toBeLessThanOrEqual(MAX_NAME);
  });
});
