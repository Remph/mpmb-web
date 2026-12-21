// The house rule's double marks on top of the PDF's plain boxes.
import { describe, expect, it } from 'vitest';
import { ui } from '../texts/both.ts';
import {
  arrowOf,
  edgeWord,
  isDouble,
  keptWeaponMarks,
  readWeaponMarks,
  weaponMarkOf,
  withDouble,
  withWeaponMark,
} from './edge.ts';

describe('double advantage and disadvantage', () => {
  it('counts only while the boxes still show the same kind of mark', () => {
    const marks = withDouble({}, 'Ste', 'adv', true);
    expect(marks).toEqual({ Ste: 'adv' });
    expect(isDouble(marks, 'Ste', 'adv')).toBe(true);
    // Changed to disadvantage elsewhere (in Acrobat): plain disadvantage, not double.
    expect(isDouble(marks, 'Ste', 'dis')).toBe(false);
    expect(isDouble(marks, 'Ste', '')).toBe(false);
    expect(isDouble(marks, 'Init', 'adv')).toBe(false);
  });

  it('a plain mark or Normal takes the double away; other rolls keep theirs', () => {
    const marks = withDouble(withDouble({}, 'Ste', 'adv', true), 'Att', 'dis', true);
    expect(withDouble(marks, 'Ste', 'adv', false)).toEqual({ Att: 'dis' });
    expect(withDouble(marks, 'Ste', '', true)).toEqual({ Att: 'dis' });
    expect(withDouble(marks, 'Ste', 'dis', true)).toEqual({ Ste: 'dis', Att: 'dis' });
  });

  it('shows two arrows and says "double"', () => {
    expect(arrowOf('adv', true)).toBe('▲▲');
    expect(arrowOf('dis', false)).toBe('▼');
    expect(edgeWord(ui.en, 'dis', true)).toBe('double disadvantage');
    expect(edgeWord(ui.de, 'adv', true)).toBe('doppelter Vorteil');
    expect(edgeWord(ui.en, 'adv', false)).toBe('advantage');
  });
});

describe('marks for one weapon', () => {
  it('sets, replaces and takes away a weapon’s own mark', () => {
    let marks = withWeaponMark({}, '+2 Halberd', { edge: 'adv', double: false });
    expect(marks).toEqual({ '+2 Halberd': { edge: 'adv' } });
    marks = withWeaponMark(marks, 'Dagger', { edge: '', double: true });
    expect(marks).toEqual({ '+2 Halberd': { edge: 'adv' }, Dagger: { edge: '' } });
    marks = withWeaponMark(marks, '+2 Halberd', { edge: 'dis', double: true });
    expect(weaponMarkOf(marks, '+2 Halberd')).toEqual({ edge: 'dis', double: true });
    expect(withWeaponMark(marks, 'Dagger', null)).toEqual({ '+2 Halberd': { edge: 'dis', double: true } });
  });

  it('finds no mark for a weapon named like a built-in key', () => {
    expect(weaponMarkOf({}, 'constructor')).toBeNull();
    expect(weaponMarkOf({}, '__proto__')).toBeNull();
  });

  it('drops the marks of weapons that left the sheet', () => {
    const marks = { Mace: { edge: 'adv' as const }, Dagger: { edge: 'dis' as const } };
    expect(keptWeaponMarks(marks, ['Mace', 'Dagger', 'Sling'])).toBeNull();
    expect(keptWeaponMarks(marks, ['Mace'])).toEqual({ Mace: { edge: 'adv' } });
    expect(keptWeaponMarks(marks, [])).toEqual({});
  });

  it('reads stored marks, dropping what is not one', () => {
    expect(readWeaponMarks(undefined)).toEqual({});
    expect(readWeaponMarks(['x'])).toEqual({});
    expect(
      readWeaponMarks({
        Mace: { edge: 'adv', double: true },
        Club: { edge: 'up' },
        Sling: 3,
        Dart: { edge: '', double: true },
      }),
    ).toEqual({ Mace: { edge: 'adv', double: true }, Dart: { edge: '' } });
  });
});
