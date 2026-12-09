// The own-monster form's lines and fields.
/* eslint-disable ts-patterns/no-magic-numbers -- an invented monster's numbers */
import { describe, expect, it } from 'vitest';
import { dataFromForm, formFromData, groupsOf, hpField, hpFrom, numberFrom, rowsOf } from './form.ts';
import { parseStatBlock } from './parse.ts';
import srd from './data/srd-creatures.json';
import type { Monster } from './monster.ts';
import type { Group } from './monster.ts';

const groups: Group[] = [
  { kind: 'traits', entries: [{ name: 'Flour Dust', text: 'Ranged attacks have Disadvantage.' }] },
  { kind: 'actions', entries: [{ name: 'Claw', text: '+8 to hit. Hit: 15 slashing damage.' }] },
  { kind: 'legendary', uses: 3, entries: [{ name: 'Claw (1)', text: 'One Claw attack.' }] },
  { kind: 'other', title: 'Mill Sprites', entries: [{ name: '', text: 'At 110 hit points two appear.' }] },
];

describe('the form lines', () => {
  it('turn boxes into lines and back', () => {
    expect(groupsOf(rowsOf(groups), 3)).toEqual(groups);
  });

  it('sort a line into its box, leave out empty lines and keep the own boxes last', () => {
    const rows = [
      { box: 'other:Mill Sprites', name: '', text: 'At 110 hit points two appear.' },
      { box: 'actions', name: ' Claw ', text: '+8 to hit.' },
      { box: 'traits', name: '', text: '  ' },
      { box: 'bonus', name: 'Flour Cloud', text: 'Teleports.' },
    ];
    expect(groupsOf(rows, null).map((g) => g.title ?? g.kind)).toEqual(['actions', 'bonus', 'Mill Sprites']);
    expect(groupsOf(rows, null)[0]?.entries).toEqual([{ name: 'Claw', text: '+8 to hit.' }]);
  });
});

describe('the fields', () => {
  it('read hit points as a number, dice or both', () => {
    expect(hpFrom('68')).toEqual({ hp: 68, hpDice: '' });
    expect(hpFrom('8d10 + 24')).toEqual({ hp: 68, hpDice: '8d10+24' });
    expect(hpFrom('70 (8d10+24)')).toEqual({ hp: 70, hpDice: '8d10+24' });
    expect(hpFrom('4W8+4')).toEqual({ hp: 22, hpDice: '4d8+4' });
    expect(hpFrom('lots')).toEqual({ hp: null, hpDice: '' });
    expect(hpFrom('')).toEqual({ hp: null, hpDice: '' });
  });

  it('write hit points back as typed', () => {
    expect(hpField(70, '8d10+24')).toBe('70 (8d10+24)');
    expect(hpField(68, '')).toBe('68');
    expect(hpField(null, '')).toBe('');
  });

  it('read whole numbers with a sign or a real minus', () => {
    expect(numberFrom('+3')).toBe(3);
    expect(numberFrom('−1')).toBe(-1);
    expect(numberFrom(' 16 ')).toBe(16);
    expect(numberFrom('3a')).toBeNull();
    expect(numberFrom('')).toBeNull();
  });
});

describe('the form', () => {
  it('shows every SRD monster and gives it back the same', () => {
    const changed = (srd as Monster[])
      .map(({ id: _id, source: _source, ...data }) => data)
      .filter((data) => JSON.stringify(dataFromForm(formFromData(data))) !== JSON.stringify(data));
    expect(changed.map((m) => m.name)).toEqual([]);
  });

  it('takes a typed hit point field and a new line', () => {
    const form = formFromData(parseStatBlock('Mother Grist').monster);
    const data = dataFromForm({
      ...form,
      hp: '8d10+24',
      ac: '16',
      rows: [...form.rows, { box: 'actions', name: 'Claw', text: '+8 to hit.' }],
    });
    expect(data).toMatchObject({ name: 'Mother Grist', hp: 68, hpDice: '8d10+24', ac: 16 });
    expect(data.groups).toEqual([{ kind: 'actions', entries: [{ name: 'Claw', text: '+8 to hit.' }] }]);
  });
});
