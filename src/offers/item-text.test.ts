import { describe, expect, it } from 'vitest';
import type { MagicItemDetail } from '../engine/magic-item-text.ts';
import { offerItemText } from './item-text.ts';

const cloak: MagicItemDetail = {
  name: 'Cloak of Protection',
  type: 'wondrous item',
  rarity: 'uncommon',
  attunement: true,
  descriptionFull: 'You gain a **+1** bonus to Armor Class and saving throws while you wear this cloak.',
  choices: [],
  versions: {},
  version: null,
};

const armor: MagicItemDetail = {
  name: 'Armor, +1, +2, or +3',
  type: 'armor (light, medium, or heavy)',
  rarity: 'rare',
  descriptionFull: 'You have a bonus to Armor Class while wearing this armor.',
  choices: ['+1 Armor (Rare)', '+2 Armor (Very Rare)'],
  versions: {
    '+1 Armor (Rare)': { name: 'Armor +1' },
    '+2 Armor (Very Rare)': { name: 'Armor +2', rarity: 'very rare' },
  },
  version: null,
};

describe('offerItemText', () => {
  it('gives the rarity, the attunement and the plain rules text', () => {
    expect(offerItemText(cloak)).toEqual({
      rarity: 'uncommon',
      attunement: true,
      prerequisite: '',
      text: 'You gain a +1 bonus to Armor Class and saving throws while you wear this cloak.',
    });
  });

  it('reads a version asked for by its own name as that version', () => {
    expect(offerItemText({ ...armor, version: '+2 Armor (Very Rare)' }).rarity).toBe('very rare');
    expect(offerItemText({ ...armor, version: '+1 Armor (Rare)' }).rarity).toBe('rare');
  });

  it('lets a version say it needs attunement where the item does not', () => {
    const versions = { ...armor.versions, '+1 Armor (Rare)': { name: 'Armor +1', attunement: true } };
    expect(offerItemText({ ...armor, versions, version: '+1 Armor (Rare)' }).attunement).toBe(true);
    expect(offerItemText(armor).attunement).toBe(false);
  });

  it('says who can use it, a version in its own words', () => {
    const prerequisite = 'Requires Attunement by a Wizard';
    expect(offerItemText({ ...cloak, prerequisite }).prerequisite).toBe(prerequisite);
    const versions = { ...armor.versions, '+1 Armor (Rare)': { name: 'Armor +1', prerequisite: 'Dwarves only' } };
    const version = '+1 Armor (Rare)';
    expect(offerItemText({ ...armor, prerequisite, versions, version }).prerequisite).toBe('Dwarves only');
  });

  it('has no text for an entry without one', () => {
    expect(offerItemText({ name: 'Odd Stone', choices: [], versions: {}, version: null })).toEqual({
      rarity: '',
      attunement: false,
      prerequisite: '',
      text: '',
    });
  });
});
