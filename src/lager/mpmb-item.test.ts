/* eslint-disable ts-patterns/no-magic-numbers -- the lengths are the test data */
import { describe, expect, test } from 'vitest';
import type { MagicItemDetail } from '../engine/magic-item-text.ts';
import { filledItem, GOES_ON, noteHasText, noteWith, rarityOf } from './mpmb-item.ts';
import { LAGER_LIMITS } from './protocol.ts';

const item = (fields: Partial<MagicItemDetail>): MagicItemDetail => ({
  name: 'Cloak of Protection',
  choices: [],
  versions: {},
  version: null,
  ...fields,
});

describe('rarityOf', () => {
  test.each([
    ['Uncommon', 'uncommon'],
    ['Very Rare', 'very rare'],
    ['rare', 'rare'],
    ['Uncommon (+1)', 'uncommon'],
    ['Uncommon (+1), Rare (+2), or Very Rare (+3)', ''],
    ['Rare (+1) or Very Rare (+2)', ''],
    ['Legendary', 'legendary'],
    ['Artifact', 'artifact'],
    ['Common', 'common'],
    ['Varies', ''],
    ['', ''],
    [undefined, ''],
  ])('%s is %s', (mpmb, rarity) => expect(rarityOf(mpmb)).toBe(rarity));
});

describe('filledItem', () => {
  test('type, rarity and attunement on the first line, then the rules text without emphasis marks', () => {
    const filled = filledItem(
      item({
        type: 'Wondrous Item',
        rarity: 'Uncommon',
        attunement: true,
        description: 'I gain a +1 bonus.',
        descriptionFull: 'You gain a +1 bonus to Armor Class while you wear this *cloak*.',
      }),
    );
    expect(filled).toEqual({
      name: 'Cloak of Protection',
      rarity: 'uncommon',
      note: 'Wondrous Item, uncommon (requires attunement)\n\nYou gain a +1 bonus to Armor Class while you wear this cloak.',
      text: 'You gain a +1 bonus to Armor Class while you wear this cloak.',
    });
  });

  test('paragraphs get a blank line between them; a table goes one row per line', () => {
    const filled = filledItem(
      item({
        name: 'Bag of Holding',
        type: 'Wondrous Item',
        descriptionFull: [
          'First **paragraph**.',
          'Second.',
          [
            ['1d8', 'Creature'],
            ['1', 'Weasel'],
          ],
        ],
      }),
    );
    expect(filled.note).toBe('Wondrous Item\n\nFirst paragraph.\n\nSecond.\n\n1d8 | Creature\n1 | Weasel');
    expect(filled.rarity).toBe('');
  });

  test('without a full text, the long one, else the short one', () => {
    expect(filledItem(item({ descriptionLong: 'Long.', description: 'Short.' })).text).toBe('Long.');
    expect(filledItem(item({ description: 'Short.' })).text).toBe('Short.');
    expect(filledItem(item({})).note).toBe('');
  });

  test('a name stays within the name limit', () => {
    const long = 'y'.repeat(LAGER_LIMITS.itemName + 1);
    expect(filledItem(item({ name: long })).name).toHaveLength(LAGER_LIMITS.itemName);
  });

  test('stays within the note limit', () => {
    const tooLong = 'x'.repeat(LAGER_LIMITS.note + 1);
    const filled = filledItem(item({ descriptionFull: tooLong }));
    expect(filled.note.length).toBeLessThanOrEqual(LAGER_LIMITS.note);
  });
});

describe('the first line', () => {
  const headOf = (fields: Partial<MagicItemDetail>) =>
    filledItem(item({ type: 'Staff', rarity: 'Rare', ...fields })).note;

  test.each([
    [{ attunement: true }, 'Staff, rare (requires attunement)'],
    [
      { attunement: true, prerequisite: 'Requires Attunement by a Bard, Cleric, or Druid' },
      'Staff, rare (requires Attunement by a Bard, Cleric, or Druid)',
    ],
    [{ attunement: true, prerequisite: 'Dwarf' }, 'Staff, rare (requires attunement; dwarf)'],
    [{ prerequisite: 'Proficiency with Medium armor' }, 'Staff, rare (proficiency with Medium armor)'],
    [{ prerequisite: ' ' }, 'Staff, rare'],
  ])('%o: %s', (fields, head) => expect(headOf(fields)).toBe(head));
});

describe('a text too long', () => {
  const paragraphs = item({ descriptionFull: ['One.', 'Two is longer.', 'Three.'] });

  test('ends at a paragraph, marked as going on', () => {
    expect(filledItem(paragraphs, null, 25).note).toBe(`One.\n\nTwo is longer.\n${GOES_ON}`);
  });

  test('stays whole when it just fits', () => {
    const whole = 'One.\n\nTwo is longer.\n\nThree.';
    expect(filledItem(paragraphs, null, whole.length).note).toBe(whole);
  });

  test('one long paragraph under the first line is cut at a word, not left out', () => {
    const long = item({ type: 'Staff', rarity: 'Rare', descriptionFull: 'It glows and hums all day long.' });
    expect(filledItem(long, null, 32).note).toBe(`Staff, rare\n\nIt glows and ${GOES_ON}`);
    expect(filledItem(paragraphs, null, 16).note).toBe(`One.\n\nTwo is ${GOES_ON}`);
  });

  test('a text without spaces is cut within the limit', () => {
    const note = filledItem(item({ descriptionFull: 'x'.repeat(50) }), null, 20).note;
    expect(note).toBe(`${'x'.repeat(18)} ${GOES_ON}`);
  });
});

describe('versions', () => {
  const armour = item({
    name: 'Armor, +1, +2, or +3',
    type: 'Armor (Any Light, Medium, or Heavy)',
    descriptionFull: 'You have a bonus to Armor Class while wearing this armor.',
    choices: ['+1 Armor (Rare)', '+2 Armor (Very Rare)', 'Plain'],
    versions: {
      '+1 Armor (Rare)': { name: 'Armor +1', rarity: 'Rare', description: 'I have a +1 bonus to AC.' },
      '+2 Armor (Very Rare)': { name: 'Armor +2', rarity: 'Very Rare' },
      Plain: {},
    },
  });

  test("a version's own name and rarity, the item's full text where the version has none", () => {
    expect(filledItem(armour, '+1 Armor (Rare)')).toEqual({
      name: 'Armor +1',
      rarity: 'rare',
      note: 'Armor (Any Light, Medium, or Heavy), rare\n\nYou have a bonus to Armor Class while wearing this armor.',
      text: 'You have a bonus to Armor Class while wearing this armor.',
    });
    expect(filledItem(armour, '+2 Armor (Very Rare)').rarity).toBe('very rare');
  });

  test('a version without a name is "Item (version)"', () => {
    expect(filledItem(armour, 'Plain').name).toBe('Armor, +1, +2, or +3 (Plain)');
  });

  test("a version's own full text wins over the item's", () => {
    const bag = item({
      name: 'Bag of Tricks',
      rarity: 'Uncommon',
      descriptionFull: 'Generic.',
      choices: ['Gray'],
      versions: { Gray: { name: 'Gray Bag of Tricks', descriptionFull: ['Gray cloth.'] } },
    });
    expect(filledItem(bag, 'Gray')).toMatchObject({
      name: 'Gray Bag of Tricks',
      rarity: 'uncommon',
      text: 'Gray cloth.',
    });
  });

  test('no version, or one the item lacks, is the item itself', () => {
    expect(filledItem(armour).name).toBe('Armor, +1, +2, or +3');
    expect(filledItem(armour, 'Nope').name).toBe('Armor, +1, +2, or +3');
  });
});

describe('the note', () => {
  const filled = filledItem(item({ type: 'Wondrous Item', descriptionFull: 'You gain a bonus.' }));

  test('a note holds the text when it has it, spaces and case aside', () => {
    expect(noteHasText('Found in a chest.\n\nYou  gain\na BONUS.', filled.text)).toBe(true);
    expect(noteHasText('Found in a chest.', filled.text)).toBe(false);
    expect(noteHasText('', '')).toBe(true);
  });

  test("MPMB's note goes after the player's own, or is the note", () => {
    expect(noteWith('Found in a chest.', filled)).toBe('Found in a chest.\n\nWondrous Item\n\nYou gain a bonus.');
    expect(noteWith('  ', filled)).toBe('Wondrous Item\n\nYou gain a bonus.');
  });
});
