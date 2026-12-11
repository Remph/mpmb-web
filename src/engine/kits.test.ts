import { describe, expect, test } from 'vitest';
import { kitLine } from './kits.ts';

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
