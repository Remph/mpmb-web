// The Actions card's Edit mode on the paladin reference character: typed rows are renamed and removed on the sheet,
// MPMB's own rows are only hidden by the app.
import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { withValues } from '../../test/fields.ts';
import { ScriptedHost } from '../../test/hosts.ts';
import type { MenuItem } from '../engine/host.ts';
import type { Step } from '../session.svelte.ts';
import { viewsOf } from '../worker/views.ts';
import { clearPress, isHidden, readActionRows, readHidden, renameSteps, withHidden } from './action-edit.ts';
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

  /** A host that answers the row button's menu with the item whose answer is `clearPress`'s. */
  class ClearHost extends ScriptedHost {
    override popUpMenu(items: MenuItem[]): string | null {
      const answer = clearPress('Reaction 1').answer;
      return items.some((item) => item.cReturn === answer) ? answer : null;
    }
  }
  const removed = (field: string, typedOver?: string) => {
    const engine = openSheet(referenceSheet('paladin8-warlock2'), new ClearHost());
    engine.edit('Reaction 3', 'Hellish Rebuke');
    if (typedOver) engine.edit(field, typedOver);
    engine.click(clearPress(field).field);
    return engine;
  };

  it("removes a typed row from the sheet with MPMB's Clear item, and the card with it", () => {
    const after = viewsOf(removed('Reaction 3').doc);
    expect(after['Reaction 3']?.value ?? '').toBe('');
    expect(readActionList(after).reaction).toEqual([]);
  });

  it('a row typed over one MPMB filled, once removed, takes the action again when MPMB adds it again', () => {
    const field = readActionRows(paladin)[1]?.rows[0]?.field ?? '';
    const [action = '', source] = (paladin[field]?.submitName ?? '').split('#!#');
    expect(action).toBe('Lay on Hands');
    const engine = removed(field, 'Healing Touch');
    expect(viewsOf(engine.doc)[field]?.submitName ?? '').toBe('');
    // What MPMB runs when it applies the feature again (a level-up): emptying the box alone left the old submitName,
    // and AddAction took the empty row for the action it already had.
    const global = engine.tools.realm.global as Record<string, (...args: unknown[]) => unknown>;
    global.AddAction?.('bonus action', action, source);
    expect(readActionList(viewsOf(engine.doc)).bonusAction.map((a) => a.name)).toContain('Lay on Hands');
  });

  it('renames a typed row; an unchanged or empty name gives no steps (empty is a removal)', () => {
    expect(readActionList(run(renameSteps(typed, 'Reaction 3', ' Fiery Rebuke '))).reaction).toEqual([
      { name: 'Fiery Rebuke', note: '', from: [] },
    ]);
    expect(renameSteps(typed, 'Reaction 3', 'Hellish Rebuke')).toEqual([]);
    expect(renameSteps(typed, 'Reaction 3', '  ')).toEqual([]);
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
