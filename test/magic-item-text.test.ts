// One magic item's entry read from MPMB's MagicItemsList on the engine (src/engine/magic-item-text.ts).
import { describe, expect, test } from 'vitest';
import { magicItemScript, readMagicItem, similarMagicItem } from '../src/engine/magic-item-text.ts';
import { filledItem } from '../src/lager/mpmb-item.ts';
import { openSheet, referenceSheet } from './characters.ts';

describe('reading one magic item', () => {
  const engine = openSheet();
  const read = (name: string) => readMagicItem(engine.evaluate(magicItemScript(name)));

  test('Cloak of Protection, by its name in any case, with its full text', () => {
    const cloak = read('cloak of PROTECTION');
    expect(cloak).toMatchObject({ name: 'Cloak of Protection', type: 'Wondrous Item', rarity: 'Uncommon' });
    expect(cloak?.attunement).toBe(true);
    expect(filledItem(cloak!).note).toBe(
      'Wondrous Item, uncommon (requires attunement)\n\n' +
        'You gain a +1 bonus to Armor Class and saving throws while you wear this cloak.',
    );
  });

  test('Staff of Healing: who can attune to it, which its rules text leaves out', () => {
    const staff = read('Staff of Healing')!;
    expect(staff.prerequisite).toBe('Requires Attunement by a Bard, Cleric, or Druid');
    expect(filledItem(staff).text).not.toMatch(/attunement by/i);
  });

  test("Bag of Holding: three paragraphs, MPMB's emphasis marks gone", () => {
    const text = filledItem(read('Bag of Holding')!).text;
    const paragraphs = 3;
    expect(text.split('\n\n')).toHaveLength(paragraphs);
    expect(text).toContain('Placing a Bag of Holding inside');
    expect(text).not.toContain('*');
  });

  test('+1 Armor: the versions, each with its name and rarity', () => {
    const armour = read('Armor, +1, +2, or +3');
    expect(armour?.choices).toEqual(['+1 Armor (Rare)', '+2 Armor (Very Rare)', '+3 Armor (Legendary)']);
    expect(filledItem(armour!, '+3 Armor (Legendary)')).toMatchObject({ name: 'Armor +3', rarity: 'legendary' });
    expect(filledItem(armour!, '+1 Armor (Rare)').text).toContain('Rare (+1)');
  });

  test("a version's own name finds its item, with that version", () => {
    expect(read('armor +2')).toMatchObject({ name: 'Armor, +1, +2, or +3', version: '+2 Armor (Very Rare)' });
  });

  test('a misspelled, shortened or longer name finds the most similar item, or its version', () => {
    const similar = (name: string) => similarMagicItem((script) => engine.evaluate(script), name);
    expect(similar('Cloak of Protecion')).toMatchObject({ item: { name: 'Cloak of Protection' }, sameWords: true });
    // The second name MPMB gives Heward's Handy Haversack.
    expect(similar('Handy Haversak')?.item.name).toBe("Heward's Handy Haversack");
    // A version's second name.
    expect(similar('Feather Token Anchor')).toMatchObject({
      item: { name: "Quaal's Feather Token", version: 'Anchor (Uncommon)' },
      sameWords: true,
    });
    expect(similar('Potion of Poison Resistence')).toMatchObject({
      item: { name: 'Potion of Resistance', version: 'Poison' },
      sameWords: true,
    });
    expect(similar('Sun Blade (heirloom)')).toMatchObject({ item: { name: 'Sun Blade' }, sameWords: false });
    expect(similar('Animated Dagger')).toBeNull();
  });

  test('Bag of Tricks: a version with a table', () => {
    const bag = read('Bag of Tricks')!;
    const gray = filledItem(bag, 'Gray');
    expect(gray).toMatchObject({ name: 'Gray Bag of Tricks', rarity: 'uncommon' });
    expect(gray.text).toContain('1d8 | Creature\n1 | Weasel');
  });

  test("a name MPMB doesn't know is null, and nothing went wrong", () => {
    expect(read('A Lump of Coal')).toBeNull();
    expect(read('quote " and \\ backslash')).toBeNull();
    expect(engine.stats.errors).toEqual([]);
  });

  test('on a reference character too', () => {
    const sheet = openSheet(referenceSheet('wizard10-evoker'));
    expect(readMagicItem(sheet.evaluate(magicItemScript('Cloak of Protection')))?.rarity).toBe('Uncommon');
  });
});
