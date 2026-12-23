// The editor's drafts: one for each stat block of a monster, as text or in the form, and what is saved from them.
import { describe, expect, it } from 'vitest';
import { blockIn, draftsOf, inMode, isChanged, monsterFrom, nextPhase, phaseHp, type Draft } from './drafts.ts';
import type { Monster, Phase } from './monster.ts';
import { parseStatBlock, statBlockText, templateText } from './parse.ts';

const TEXT = 'Bellkeeper\nLarge Undead, CR 6\nAC 15, HP 136, Speed 9 m\n\nActions\nAnchor Chain. +7 to hit.';
const block = parseStatBlock(TEXT).monster;
const cracks: Phase = { id: 'phase:1', name: 'The Bell Cracks', hp: 'full', block: { ...block, name: '', cr: '7' } };
const keeper: Monster = { ...block, id: 'own:keeper', source: 'own', phases: [cracks] };
const opened = () => draftsOf(TEXT, keeper);
const typed = (draft: Draft, from: string, to: string): Draft => ({ ...draft, text: draft.text.replace(from, to) });
const named = (draft: Draft, change: Partial<NonNullable<Draft['phase']>>): Draft => ({
  ...draft,
  phase: { ...draft.phase!, ...change },
});

describe('the drafts of a monster', () => {
  it('give back the monster they were opened with, typed or in the form', () => {
    expect(monsterFrom(opened(), 'own:keeper')).toEqual(keeper);
    const forms = opened().map((draft) => inMode(draft, 'form'));
    expect(monsterFrom(forms, 'own:keeper')).toEqual(keeper);
    expect(
      monsterFrom(
        forms.map((draft) => inMode(draft, 'paste')),
        'own:keeper',
      ),
    ).toEqual(keeper);
  });

  it('have no phases until one is added; it copies the last block and how that is typed', () => {
    const plain = draftsOf(TEXT, null);
    expect(monsterFrom(plain, 'own:x')).not.toHaveProperty('phases');
    const two = [...plain, nextPhase(plain)];
    expect(blockIn(two[1]!)).toEqual(block);
    const changed = [two[0]!, inMode(typed(two[1]!, 'AC 15', 'AC 13'), 'form')];
    const third = nextPhase(changed);
    expect(third.mode).toBe('form');
    expect(blockIn(third).ac).toBe(blockIn(changed[1]!).ac);
    expect(third.phase!.id).not.toBe(changed[1]!.phase!.id);
  });

  it('rename the phases with the monster, unless a phase has a name of its own', () => {
    const [first, second] = opened();
    const renamed = typed(first!, 'Bellkeeper', 'Bell Warden');
    expect(monsterFrom([renamed, second!], 'x').phases![0]!.block.name).toBe('');
    const wraith = typed(second!, 'Bellkeeper', 'Bell Wraith');
    expect(monsterFrom([renamed, wraith], 'x').phases![0]!.block.name).toBe('Bell Wraith');
  });

  it('add a phase that follows a rename not saved yet, also as a copy of a phase that still says the old name', () => {
    const [first, second] = opened();
    const renamed = [typed(first!, 'Bellkeeper', 'Bell Warden'), second!];
    const third = nextPhase(renamed);
    expect(blockIn(third).name).toBe('Bell Warden');
    expect(monsterFrom([...renamed, third], 'x').phases!.map((phase) => phase.block.name)).toEqual(['', '']);
    const wraith = [first!, typed(second!, 'Bellkeeper', 'Bell Wraith')];
    expect(blockIn(nextPhase(wraith)).name).toBe('Bell Wraith');
  });

  it('read the hit points a phase starts with', () => {
    const own = (number: string) => phaseHp({ ...opened()[1]!.phase!, hp: 'own', number });
    expect([own('80'), own(' 80 '), own(''), own('0'), own('-4'), own('lots')]).toEqual([
      80,
      80,
      null,
      null,
      null,
      null,
    ]);
    expect(phaseHp(opened()[1]!.phase!)).toBe('full');
  });
});

describe('whether something isn’t kept yet', () => {
  it('is no for a monster only looked at, also in the form', () => {
    expect(isChanged(opened(), opened())).toBe(false);
    expect(
      isChanged(
        opened().map((draft) => inMode(draft, 'form')),
        opened(),
      ),
    ).toBe(false);
    const plain = draftsOf(TEXT, null);
    expect(isChanged([inMode(plain[0]!, 'form')], plain)).toBe(false);
    expect(isChanged([{ ...plain[0]!, text: statBlockText(block) }], plain)).toBe(false);
    const empty = draftsOf('', null);
    expect(isChanged([{ ...empty[0]!, text: templateText() }], empty)).toBe(false);
  });

  it('is yes for a changed text, a phase added, removed, renamed or with other hit points', () => {
    const [first, second] = opened();
    expect(isChanged([typed(first!, 'AC 15', 'AC 16'), second!], opened())).toBe(true);
    expect(isChanged([first!, typed(second!, 'AC 15', 'AC 16')], opened())).toBe(true);
    expect(isChanged([first!], opened())).toBe(true);
    expect(isChanged([...opened(), nextPhase(opened())], opened())).toBe(true);
    expect(isChanged([first!, named(second!, { name: 'Crack' })], opened())).toBe(true);
    expect(isChanged([first!, named(second!, { hp: 'stay' })], opened())).toBe(true);
    const plain = draftsOf(TEXT, null);
    expect(isChanged([typed(plain[0]!, 'AC 15', 'AC 16')], plain)).toBe(true);
    // A line the reading would drop is typed all the same.
    expect(isChanged([typed(plain[0]!, 'Actions', 'Lair Actions\n\nActions')], plain)).toBe(true);
  });
});
