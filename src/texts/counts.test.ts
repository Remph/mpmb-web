import { describe, expect, it } from 'vitest';
import { counted } from '../i18n.ts';
import { ui } from './both.ts';

describe('counters', () => {
  it('say one thing in the singular', () => {
    expect(counted(ui.en.spellChargesOne, ui.en.spellCharges, 1)).toBe('1 charge');
    expect(counted(ui.en.spellChargesOne, ui.en.spellCharges, 7)).toBe('7 charges');
    expect(counted(ui.de.spellChargesOne, ui.de.spellCharges, 1)).toBe('1 Ladung');
    expect(counted(ui.de.spellChargesOne, ui.de.spellCharges, 7)).toBe('7 Ladungen');
    // Counted by how many may be picked, not by how many are.
    expect(counted(ui.en.spellsPartSpellsOne, ui.en.spellsPartSpells, 1, { n: 0 })).toBe('0 of 1 spell');
    expect(counted(ui.en.spellsPartSpellsOne, ui.en.spellsPartSpells, 4, { n: 1 })).toBe('1 of 4 spells');
  });
});
