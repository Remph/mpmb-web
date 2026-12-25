/* eslint-disable ts-patterns/no-magic-numbers -- counts of letters are the test data */
import { describe, expect, test } from 'vitest';
import { mistakes, similarName, type KnownName } from './similar-names.ts';

const item = (name: string, ...others: string[]): KnownName[] => [
  { item: name, name, find: name },
  ...others.map((other) => ({ item: name, name: other, find: other })),
];

const NAMES = [
  ...item('Amulet of Health'),
  ...item('Animated Shield'),
  ...item('Armor, +1, +2, or +3', 'Armor +1', 'Armor +2', 'Armor +3'),
  ...item('Bag of Beans'),
  ...item('Bag of Holding'),
  ...item('Bag of Tricks'),
  ...item('Boots of Elvenkind'),
  ...item('Boots of the Winterlands'),
  ...item('Cloak of Displacement'),
  ...item('Cloak of Elvenkind'),
  ...item('Cloak of Protection'),
  ...item('Cloak of the Bat'),
  ...item('Defender'),
  ...item('Dancing Sword'),
  ...item('Eyes of the Eagle'),
  ...item('Flame Tongue'),
  ...item('Folding Boat'),
  ...item('Gauntlets of Ogre Power'),
  ...item('Sun Blade'),
  ...item('Potion of Healing', 'Potion of Healing \ufeff', 'Potion of Greater Healing'),
  ...item('Potion of Poison'),
  ...item('Potion of Resistance', 'Potion of Poison Resistance', 'Potion of Fire Resistance'),
  ...item('Ring of Protection'),
  ...item('Ring of Resistance', 'Ring of Poison Resistance'),
  ...item('Shield, +1, +2, or +3', 'Shield +1'),
  ...item('Spell Scroll', 'Spell Scroll (Level 1)', 'Spell Scroll (Level 2)', 'Spell Scroll (Level 3)'),
  ...item('Sword of Sharpness'),
];
const found = (typed: string) => {
  const similar = similarName(typed, NAMES);
  return similar && [similar.known.find, similar.sameWords];
};

describe('a magic item by a similar name', () => {
  test.each([
    ['Amulett of Health', 'Amulet of Health'],
    ['Gauntlets of Orge Power', 'Gauntlets of Ogre Power'],
    ['Eyes of Eagle', 'Eyes of the Eagle'],
    ['bag of hold', 'Bag of Holding'],
    ['bagofholding', 'Bag of Holding'],
    ['Flametongue', 'Flame Tongue'],
    ['Healing potion', 'Potion of Healing'],
    ['+2 Armour', 'Armor +2'],
    ['Greater Healing', 'Potion of Greater Healing'],
    ['Potion of Poison Resistence', 'Potion of Poison Resistance'],
    ['Boots of the Winter Lands', 'Boots of the Winterlands'],
    ['Spell Scroll, Level 3', 'Spell Scroll (Level 3)'],
    ['Bags of Holding', 'Bag of Holding'],
    ['aBg of Holding', 'Bag of Holding'],
    // One letter from the Folding Boat too, but the bag has the very word.
    ['Holding', 'Bag of Holding'],
  ])('%s is %s, misspelled or shortened', (typed, name) => {
    expect(found(typed)).toEqual([name, true]);
  });

  test.each([
    ['Sun Blade (heirloom)', 'Sun Blade'],
    ['Flame Tongue Longsword', 'Flame Tongue'],
    ['Ring of Protection +1', 'Ring of Protection'],
    ['2 Potions of Healing', 'Potion of Healing'],
    ['2 Spell Scrolls (Level 1)', 'Spell Scroll (Level 1)'],
    ['Bag of Holding 2', 'Bag of Holding'],
    ['Bag of Holding B', 'Bag of Holding'],
  ])('%s is a %s, and says something more', (typed, name) => {
    expect(found(typed)).toEqual([name, false]);
  });

  test.each([
    'Animated Dagger',
    'Bag',
    'Cloak of Whispers',
    'Longsword +1',
    'Throwing Shield',
    'Shield +4',
    'Cloak of the Cat',
    '3',
    '!!!',
    '',
  ])('nothing is like "%s"', (typed) => {
    expect(found(typed)).toBeNull();
  });

  test.each(['Resistance', 'Elvenkind', 'Protection'])('"%s" shortens several items, so it is none', (typed) => {
    expect(found(typed)).toBeNull();
  });

  test('no names, nothing found', () => {
    expect(similarName('Bag of Holding', [])).toBeNull();
  });
});

test('mistakes: a letter added, dropped, changed or swapped counts one', () => {
  expect(mistakes('amulet', 'amulett')).toBe(1);
  expect(mistakes('ogre', 'orge')).toBe(1);
  expect(mistakes('ring', 'wing')).toBe(1);
  expect(mistakes('', 'rod')).toBe(3);
  expect(mistakes('rope', 'rope')).toBe(0);
});
