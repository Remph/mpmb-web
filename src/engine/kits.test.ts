import { describe, expect, test } from 'vitest';
import { kitLine, withBackgroundGold } from './kits.ts';

const ROGUE_ARROWS = 20;
const ROGUE_DAGGERS = 2;
const ROGUE_GOLD = 8;

describe('a kit as one line', () => {
  test('MPMB’s names without the pack’s price, the ", with:" or the "- ", counts after the name, the gold last', () => {
    const line = kitLine(
      {
        items: [
          { name: "Burglar's pack (16 gp)", amount: 1 },
          { name: 'Dagger', amount: ROGUE_DAGGERS },
          { name: 'Quiver, with:', amount: 1 },
          { name: '- Arrows', amount: ROGUE_ARROWS },
          { name: 'Half-plate', amount: 1 },
        ],
        gold: ROGUE_GOLD,
        answer: 'primaryclass#equipment_1stpage#0',
      },
      'GP',
    );
    expect(line).toBe("Burglar's pack, Dagger ×2, Quiver, Arrows ×20, Half-plate, 8 GP");
  });

  test('gold only', () => {
    expect(kitLine({ items: [], gold: 100, answer: 'primaryclass#equipment#1' }, 'GM')).toBe('100 GM');
  });
});

describe('the background’s 50 GP on top of the gold there is', () => {
  test.each([
    ['', '50'],
    ['0', '50'],
    ['7', '57'],
    ['12.35', '62.35'],
    ['12,5', '62,5'],
    [' 12,5 ', '62,5'],
    ['0,1', '50,1'],
    // Not a number: what the player wrote stays readable.
    ['a pouch', 'a pouch + 50'],
  ])('“%s” becomes “%s”', (before, after) => {
    expect(withBackgroundGold(before)).toBe(after);
  });
});
