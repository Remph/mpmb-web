import { describe, expect, it } from 'vitest';
import { marked, textLines } from './marks.ts';
import { inUnits } from './units.ts';

/** Only the marked words, as "kind:text" (and the dice behind a damage mark). */
const marks = (text: string) =>
  marked(text)
    .filter((s) => s.kind !== 'text')
    .map((s) => `${s.kind}:${s.text}${s.kind === 'damage' && s.dice ? `(${s.dice})` : ''}`);

describe('marked', () => {
  it('marks to hit, damage with its dice, and a condition', () => {
    expect(marks('Melee (5 ft), +4 to hit. Hit: 5 (1d6+2) piercing damage. The target is knocked Prone.')).toEqual([
      'hit:+4',
      'damage:5(1d6+2)',
      'condition:Prone',
    ]);
  });

  it("marks the SRD 5.2's attack rolls and saving throws", () => {
    expect(marks('Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Slashing damage.')).toEqual([
      'hit:+4',
      'damage:5(1d6 + 2)',
    ]);
    expect(marks('Dexterity Saving Throw: DC 21, each creature. Failure: 59 (17d6) Fire damage.')).toEqual([
      'hit:DC 21',
      'damage:59(17d6)',
    ]);
  });

  it('marks a save DC with its ability, in English and German', () => {
    expect(marks('DC 15 Wisdom save or 9 psychic damage.')).toEqual(['hit:DC 15 Wisdom', 'damage:9']);
    expect(marks('Rettungswurf SG 13 Konstitution oder vergiftet')).toEqual([
      'hit:SG 13 Konstitution',
      'condition:vergiftet',
    ]);
  });

  it('shows the average of bare dice and keeps the dice for the switch', () => {
    expect(marks('an extra 2d4 Bludgeoning damage and +1d6 poison')).toEqual(['damage:5(2d4)', 'damage:3(1d6)']);
  });

  it('marks German damage, written as one word or two, and German dice', () => {
    expect(marks('Treffer: 7 (2W4+2) Stichschaden und 9 nekrotischen Schaden, dazu 1W6 Feuer')).toEqual([
      'damage:7(2W4+2)',
      'damage:9',
      'damage:3(1W6)',
    ]);
  });

  it('leaves numbers alone that are no damage', () => {
    expect(marks('Teleports up to 9 m. It has 30 gp and 2 heads.')).toEqual([]);
    expect(marks('Recharge 5-6, within 1.5 m fire')).toEqual([]);
  });

  it('does not take a condition out of a longer word', () => {
    expect(marks('Poison damage, poisonous, Proneness')).toEqual([]);
  });

  it("keeps MPMB's bold", () => {
    expect(marks('**At Will**: *Detect Magic*')).toEqual(['strong:At Will', 'em:Detect Magic']);
  });

  it("keeps MPMB's emphasis", () => {
    expect(marks('*Failure*: Prone. *Success*: half.')).toEqual(['em:Failure', 'condition:Prone', 'em:Success']);
  });

  it('gives back the whole text, marks included', () => {
    const text = 'Claw. +8 to hit, reach 1.5 m. Hit: 15 slashing damage, Frightened.';
    expect(
      marked(text)
        .map((s) => (s.kind === 'damage' && s.dice ? `${s.text}` : s.text))
        .join(''),
    ).toBe(text);
  });
});

describe('inUnits', () => {
  it('turns feet into metres the way the table does', () => {
    // With a no-break space before "m".
    const nb = (text: string) => text.replaceAll(' m', '\u00a0m');
    expect(inUnits('40 ft, Climb 30 ft', 'm', 'en')).toBe(nb('12 m, Climb 9 m'));
    expect(inUnits('Melee (5 ft), range 80/320 ft.', 'm', 'en')).toBe(nb('Melee (1.5 m), range 24/96 m.'));
    expect(inUnits('within 5 feet, a 15-foot cone', 'm', 'de')).toBe(nb('within 1,5 m, a 4,5 m cone'));
  });

  it('keeps feet when feet are picked, and leaves other numbers', () => {
    expect(inUnits('40 ft', 'ft', 'en')).toBe('40 ft');
    expect(inUnits('30 gp, 2 feats', 'm', 'en')).toBe('30 gp, 2 feats');
  });
});

describe('textLines', () => {
  it("gives a die table's rows their roll", () => {
    expect(textLines('A curse (d4):\n1\tCurdle. Poisoned\n5-6  Roar.\nThen it ends.')).toEqual([
      { roll: null, text: 'A curse (d4):' },
      { roll: '1', text: 'Curdle. Poisoned' },
      { roll: '5-6', text: 'Roar.' },
      { roll: null, text: 'Then it ends.' },
    ]);
  });
});
