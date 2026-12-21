// The Actions card's Edit mode on the paladin reference character: typed rows are renamed and removed on the sheet,
// MPMB's own rows are only hidden by the app.
import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { withValues } from '../../test/fields.ts';
import type { Step } from '../session.svelte.ts';
import { viewsOf } from '../worker/views.ts';
import { isHidden, readActionRows, readHidden, removeSteps, renameSteps, withHidden } from './action-edit.ts';
import { actionItem, readActionList } from './actions.ts';

const paladin = viewsOf(openSheet(referenceSheet('paladin8-warlock2')).doc);
const typed = withValues(paladin, { 'Reaction 3': 'Hellish Rebuke', 'Bonus Action 6': 'Shield of Faith (old)' });

describe('readActionRows', () => {
  it("lists MPMB's rows with their source and typed rows without, the basic ones aside", () => {
    const [action, bonus, reaction] = readActionRows(typed);
    expect(action).toMatchObject({ kind: 'action', rows: [] });
    expect(bonus?.rows.map((r) => [r.text, r.from.length > 0])).toEqual([
      ['Lay on Hands', true],
      ['Divine Sense (Channel Divinity)', true],
      ['Draconic Flight', true],
      ['Shield of Faith (old)', false],
    ]);
    expect(reaction?.rows).toEqual([{ field: 'Reaction 3', text: 'Hellish Rebuke', from: [] }]);
    // "+ Own" writes into the first empty row of its kind.
    expect(reaction?.empty).toBe('Reaction 2');
    expect(action?.empty).not.toBeNull();
  });

  it('counts a row the player typed over as typed: the source MPMB left belongs to the old text', () => {
    const field = readActionRows(paladin)[1]?.rows[0]?.field ?? '';
    const over = withValues(paladin, { [field]: 'Healing Touch' });
    expect(readActionRows(over)[1]?.rows[0]).toEqual({ field, text: 'Healing Touch', from: [] });
  });
});

describe('rename and remove', () => {
  const run = (steps: Step[]) => {
    const engine = openSheet(referenceSheet('paladin8-warlock2'));
    engine.edit('Reaction 3', 'Hellish Rebuke');
    steps.forEach((step) => ('edit' in step ? engine.edit(step.edit, step.text) : engine.click(step.click)));
    return viewsOf(engine.doc);
  };

  it('removes a typed row from the sheet, and the card with it', () => {
    const after = run(removeSteps('Reaction 3'));
    expect(after['Reaction 3']?.value ?? '').toBe('');
    expect(readActionList(after).reaction).toEqual([]);
  });

  it('renames a typed row; an unchanged name changes nothing and an empty one removes it', () => {
    expect(readActionList(run(renameSteps(typed, 'Reaction 3', ' Fiery Rebuke '))).reaction).toEqual([
      { name: 'Fiery Rebuke', note: '', from: [] },
    ]);
    expect(renameSteps(typed, 'Reaction 3', 'Hellish Rebuke')).toEqual([]);
    expect(renameSteps(typed, 'Reaction 3', '  ')).toEqual([{ edit: 'Reaction 3', text: '' }]);
  });
});

describe('hidden rows', () => {
  it('hides by kind, name and note, case aside, and shows again', () => {
    const hidden = withHidden([], 'bonus', 'Divine Sense (Channel Divinity)', true);
    expect(isHidden(hidden, 'bonus', actionItem('divine sense (channel divinity)'))).toBe(true);
    expect(isHidden(hidden, 'bonus', actionItem('Divine Sense'))).toBe(false);
    expect(isHidden(hidden, 'reaction', actionItem('Divine Sense (Channel Divinity)'))).toBe(false);
    // Hiding twice keeps one entry; showing takes it out.
    expect(withHidden(hidden, 'bonus', 'Divine Sense (Channel Divinity)', true)).toHaveLength(1);
    expect(withHidden(hidden, 'bonus', 'Divine Sense (Channel Divinity)', false)).toEqual([]);
  });

  it('reads only well-formed entries from storage', () => {
    expect(
      readHidden([
        { kind: 'bonus', text: 'Lay on Hands' },
        { kind: 'free', text: 'x' },
        { kind: 'reaction', text: ' ' },
        'Lay on Hands',
        null,
      ]),
    ).toEqual([{ kind: 'bonus', text: 'Lay on Hands' }]);
    expect(readHidden(undefined)).toEqual([]);
  });
});
