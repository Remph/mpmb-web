import { describe, expect, test } from 'vitest';
import { answerChanges, answerSources, changeKindsOf, mergeKinds } from './guided.ts';
import type { DialogView } from './host.ts';

const view = (name: string, elements: DialogView['description']['elements'] = []): DialogView => ({
  description: { name, elements },
  state: { chHP: false },
  enabled: {},
  visible: {},
  red: {},
  choices: {},
});

/** MPMB's Changes dialog after a first class: hit points and skills, each part with its "Don't alert me" box. */
const CHANGES = view('CHANGES ALERT DIALOG', [
  {
    type: 'view',
    elements: [
      { type: 'static_text', item_id: 'Hea0', name: 'Changes Requiring Your Attention' },
      {
        type: 'view',
        item_id: 'sect',
        elements: [
          { type: 'cluster', name: 'Hit Points', elements: [{ type: 'check_box', item_id: 'chHP' }] },
          { type: 'cluster', name: 'Skill Proficiencies', elements: [{ type: 'check_box', item_id: 'chSK' }] },
        ],
      },
      { type: 'ok', item_id: 'CLOS' },
    ],
  },
]);

describe('the guide keeps MPMB’s reminders away', () => {
  test('reads the parts of a Changes dialog from its check boxes, in order', () => {
    expect(changeKindsOf(CHANGES.description.elements)).toEqual(['chHP', 'chSK']);
    expect(changeKindsOf([{ type: 'check_box', item_id: 'other' }])).toEqual([]);
  });

  test('closes the Changes dialog as it is and says what it was about', () => {
    expect(answerChanges(CHANGES)).toEqual({
      reply: { type: 'close', result: 'ok', state: { chHP: false } },
      kinds: ['chHP', 'chSK'],
    });
  });

  test('leaves every other dialog to the player', () => {
    expect(answerChanges(view('ASK USER DIALOG'))).toBeNull();
    expect(answerSources(view('ASK USER DIALOG'))).toBeNull();
  });

  test('the Source Selection on a new sheet: OK with its defaults', () => {
    expect(answerSources(view('SOURCE SELECTION DIALOG'))).toEqual({
      type: 'close',
      result: 'ok',
      state: { chHP: false },
    });
  });

  test('adds new kinds once each, after those seen before', () => {
    expect(mergeKinds(['chHP'], ['chSK', 'chHP', 'chSK'])).toEqual(['chHP', 'chSK']);
  });
});
