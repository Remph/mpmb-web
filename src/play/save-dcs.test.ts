/* eslint-disable ts-patterns/no-magic-numbers -- save DCs are the test data */
import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { withValues } from '../../test/fields.ts';
import { viewsOf } from '../worker/views.ts';
import { readSaveDcs } from './save-dcs.ts';
import { readSpells } from './spells.ts';

/** The blue field that adds to the Warlock's save DC on the spell sheet; the Paladin's is number 0. */
const WARLOCK_BONUS = 'P6.SSfront.BlueText.spellshead.dc.1';

const paladin = () => openSheet(referenceSheet('paladin8-warlock2'));
const wizard = () => openSheet(referenceSheet('wizard10-evoker'));
const dcs = (engine: ReturnType<typeof openSheet>) => readSaveDcs(viewsOf(engine.doc));

describe('spell save DCs', () => {
  it('is one number while every class has the same', () => {
    expect(dcs(paladin())).toEqual([{ value: '16', names: ['Paladin', 'Warlock'] }]);
    expect(dcs(wizard())).toEqual([{ value: '15', names: ['Wizard'] }]);
  });

  it('counts an item that raises only spell save DCs, also when the character is opened again', () => {
    const engine = wizard();
    engine.edit('Extra.Magic Item 1', 'Robe of the Archmagi');
    expect(dcs(engine)).toEqual([{ value: '17', names: ['Wizard'] }]);
    const again = openSheet(engine.snapshot());
    expect(dcs(again)).toEqual([{ value: '17', names: ['Wizard'] }]);
    // Page 1's own box too: Build and a filled PDF show it.
    expect(again.doc.states.get('Spell save DC 1')?.value).toBe('17');
  });

  it("shows each class's own DC when a bonus counts for one of them", () => {
    const engine = paladin();
    engine.edit(WARLOCK_BONUS, '2');
    // Page 1 has one box for both and shows the lowest.
    expect(engine.doc.states.get('Spell save DC 1')?.value).toBe('16');
    expect(dcs(engine)).toEqual([
      { value: '16', names: ['Paladin'] },
      { value: '18', names: ['Warlock'] },
    ]);
    // The same numbers as on the Spells tab.
    const tab = readSpells(viewsOf(engine.doc)).map((source) => [source.key, source.dc]);
    expect(tab.slice(0, 2)).toEqual([
      ['paladin', '16'],
      ['warlock', '18'],
    ]);
  });

  it("takes page 1's DC for a class without spells on the sheet", () => {
    const engine = wizard();
    engine.edit('Class and Levels', 'Wizard 5, Monk 4');
    expect(dcs(engine)).toEqual([
      { value: '12', names: ['Monk'] },
      { value: '15', names: ['Wizard'] },
    ]);
    const monk = openSheet();
    monk.edit('Class and Levels', 'Monk 5');
    expect(dcs(monk)).toEqual([{ value: '11', names: ['Monk'] }]);
  });

  it('shows both DCs of a class whose own features use another ability than its spells', () => {
    const engine = wizard();
    // As for a rogue whose subclass casts: Cunning Strike uses Dexterity, the spells use Intelligence.
    engine.evaluate('CurrentClasses.wizard.abilitySave = 2; SetTheAbilitySaveDCs(); this.calculateNow();');
    expect(engine.doc.states.get('Spell DC 1 Mod')?.value).toBe('Dex Mod');
    expect(dcs(engine)).toEqual([
      { value: '14', names: ['Wizard Dex'] },
      { value: '15', names: ['Wizard Int'] },
    ]);
  });

  it("keeps page 1's DC for an ability the player picked by hand, and shows nothing on a blank sheet", () => {
    const byHand = withValues(viewsOf(paladin().doc), { 'Spell DC 1 Mod': 'Wis Mod', 'Spell save DC 1': '13' });
    expect(readSaveDcs(byHand)).toEqual([{ value: '13', names: [] }]);
    expect(dcs(openSheet())).toEqual([]);
  });
});
