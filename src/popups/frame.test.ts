import { describe, expect, test } from 'vitest';
import type { DialogDescription, DialogElement } from '../engine/host.ts';
import { ui } from '../texts/both.ts';
import { frameDialog, mpmbText, plainDigits, takeReminders } from './frame.ts';
import { acrobatLabel } from './labels.ts';

const en = ui.en;
const de = ui.de;

/** MPMB's toUni digits: 𝟑𝟎𝟎 for 300 (Mathematical Bold Digit Zero is U+1D7CE). */
const BOLD_ZERO = 0x1d7ce;
const maths = (digits: string): string => [...digits].map((d) => String.fromCodePoint(BOLD_ZERO + Number(d))).join('');
/** Acrobat's widths in MPMB's descriptions, kept in the fixtures as MPMB writes them. */
const BOX_CHARS = 30;
const PART_WIDTH = 500;
const TEXT_WIDTH = 375;
const TWO_BOXES = 2;

const walk = (elements: DialogElement[] = []): DialogElement[] =>
  elements.flatMap((element) => [element, ...walk(element.elements)]);
/** What an element shows: its name, or a closing button's name. */
const shownOf = (e: DialogElement): string => [e.name, e.ok_name].filter((v) => typeof v === 'string').join('');
const texts = (elements: DialogElement[]): string[] => walk(elements).map(shownOf).filter(Boolean);

/** AskUserOptions' dialog for one language, as Functions2.js builds it (the parts the frame reads). */
const languageAsk = (boxes = 1): DialogDescription => ({
  name: 'ASK USER DIALOG',
  elements: [
    {
      type: 'view',
      elements: [
        { type: 'static_text', item_id: 'head', font: 'heading', bold: true, name: 'Select proficiencies' },
        {
          type: 'view',
          align_children: 'align_row',
          elements: [
            {
              type: 'view',
              elements: [
                { type: 'static_text', item_id: 'txt0', name: 'Regarding:' },
                { type: 'static_text', item_id: 'txt2', name: 'Gained from:' },
              ],
            },
            {
              type: 'view',
              elements: [
                { type: 'static_text', item_id: 'txt1', bold: true, name: 'Languages' },
                { type: 'static_text', item_id: 'txt3', bold: true, name: "Rogue: Thieves' Cant" },
              ],
            },
          ],
        },
        {
          type: 'view',
          elements: Array.from({ length: boxes }, (_, i) => ({
            type: 'view',
            elements: [
              { type: 'edit_text', item_id: `r00${i}`, char_width: BOX_CHARS },
              { type: 'static_text', item_id: `t00${i}`, name: 'Already known!' },
            ],
          })),
        },
        { type: 'static_text', item_id: 'txtO', name: "Currently already known: Common and Thieves' Cant." },
        { type: 'static_text', item_id: 'txtL', name: 'You can always change what you set here …' },
        { type: 'ok' },
      ],
    },
  ],
});

/** The Changes alert at a level up (Functions3.js): XP and HP parts, MPMB's numbers in toUni digits. */
const changesAlert = (): DialogDescription => {
  const checkbox = "Don't alert me about these changes (unless there is another change I do want to be alerted about).";
  return {
    name: 'CHANGES ALERT DIALOG',
    elements: [
      {
        type: 'view',
        elements: [
          {
            type: 'view',
            elements: [
              { type: 'image', item_id: 'img1' },
              {
                type: 'static_text',
                item_id: 'Hea0',
                font: 'title',
                bold: true,
                name: 'Changes Requiring Your Attention',
              },
            ],
          },
          {
            type: 'static_text',
            item_id: 'txt0',
            name: 'The things you just changed has effected the things listed below.\nYou can always use the [ESC] key to close this dialog.',
          },
          {
            type: 'view',
            item_id: 'sect',
            elements: [
              {
                type: 'cluster',
                name: 'Experience Points',
                width: PART_WIDTH,
                elements: [
                  {
                    type: 'view',
                    elements: [
                      {
                        type: 'static_text',
                        width: TEXT_WIDTH,
                        name: `The current amount of experience points (${maths('0')}) are not enough to attain the current level (${maths('2')}), as that requires ${maths('300')} experience points.\nThe total XP has now been updated to ${maths('300')}.`,
                      },
                      { type: 'button', item_id: 'bXPo', name: 'Change XP back to 0' },
                    ],
                  },
                  { type: 'check_box', item_id: 'chXP', name: checkbox },
                ],
              },
              {
                type: 'cluster',
                name: 'Hit Points',
                elements: [
                  {
                    type: 'view',
                    elements: [
                      {
                        type: 'static_text',
                        name: `The hit die and/or hit point maximum of the character have changed.\nAs HP has been set to update automatically, the Maximum Hit Points have been changed from ${maths('10')} to ${maths('17')}.`,
                      },
                      { type: 'button', item_id: 'bHPc', name: 'See Changes' },
                    ],
                  },
                  { type: 'check_box', item_id: 'chHP', name: checkbox },
                ],
              },
              {
                type: 'cluster',
                name: 'Ability Scores',
                elements: [
                  { type: 'static_text', name: 'A change to ability scores has been detected.' },
                  { type: 'check_box', item_id: 'chAS', name: checkbox },
                ],
              },
            ],
          },
          {
            type: 'view',
            elements: [
              { type: 'ok', item_id: 'CLOS', ok_name: 'Close' },
              { type: 'ok_cancel', item_id: 'CNCL', alignment: 'align_offscreen', ok_name: 'Close' },
            ],
          },
        ],
      },
    ],
  };
};

describe('MPMB’s texts in the app’s frame', () => {
  test('maths digits become plain digits, other text stays', () => {
    expect(plainDigits(`${maths('300')} XP, level ${maths('2')}`)).toBe('300 XP, level 2');
    expect(plainDigits('Dagger 1d4')).toBe('Dagger 1d4');
  });

  test('maths letters too: 𝐁𝐚𝐜𝐤𝐠𝐫𝐨𝐮𝐧𝐝 reads Background', () => {
    const bold = [...'Background'].map((c) =>
      String.fromCodePoint(c === c.toUpperCase() ? 0x1d400 + c.charCodeAt(0) - 65 : 0x1d41a + c.charCodeAt(0) - 97),
    );
    expect(plainDigits(`score: ${bold.join('')}`)).toBe('score: Background');
  });

  test('the Escape advice goes', () => {
    expect(mpmbText('Its functions.\nYou can always use the [ESC] key to close this dialog.')).toBe('Its functions.');
  });

  test('any dialog: "MPMB asks", its first short bold line as the title (and not in the body twice)', () => {
    const framed = frameDialog(
      {
        name: 'ASK USER DIALOG',
        elements: [
          { type: 'static_text', bold: true, name: 'Select Size Category for Halfling' },
          { type: 'static_text', name: `Choose ${maths('1')}.` },
        ],
      },
      {},
      {},
      en,
    );
    expect(framed).toMatchObject({ eyebrow: 'MPMB asks', title: 'Select Size Category for Halfling', kind: 'frame' });
    expect(texts(framed.elements)).toEqual(['Choose 1.']);
  });

  test('a long heading with a feat’s full name is still the title, not "Ask user" (Sage’s Magic Initiate)', () => {
    const heading = 'Select Spellcasting Ability for Magic Initiate [Wizard] (feat)';
    const framed = frameDialog(
      {
        name: 'ASK USER DIALOG',
        elements: [
          { type: 'static_text', item_id: 'head', font: 'heading', bold: true, name: heading },
          { type: 'static_text', item_id: 'txtA', name: 'The spellcasting ability for Magic Initiate …' },
        ],
      },
      {},
      {},
      en,
    );
    expect(framed.title).toBe(heading);
    expect(texts(framed.elements)).toEqual(['The spellcasting ability for Magic Initiate …']);
  });

  test('a dialog with a name of its own keeps it: "MPMB asks Source selection"', () => {
    const framed = frameDialog(
      { name: 'SOURCE SELECTION DIALOG', elements: [{ type: 'static_text', bold: true, name: 'Select resources' }] },
      {},
      {},
      en,
    );
    expect(framed).toMatchObject({ eyebrow: 'MPMB asks', title: 'Source selection' });
    expect(texts(framed.elements)).toEqual(['Select resources']);
  });

  test('a dialog whose first text is a paragraph keeps its own name as the title', () => {
    const framed = frameDialog(
      { name: 'SOURCE SELECTION DIALOG', elements: [{ type: 'static_text', name: 'Pick the sources …' }] },
      {},
      {},
      en,
    );
    expect(framed.title).toBe('Source selection');
    expect(texts(framed.elements)).toEqual(['Pick the sources …']);
  });
});

describe('the language question in the app’s words', () => {
  test('title, where it comes from, what is known, a labelled box with MPMB’s reminder as placeholder', () => {
    const description = languageAsk();
    const reminders = takeReminders(description, { r000: 'from Rogue' });
    expect(reminders).toEqual({ r000: 'from Rogue' });
    const framed = frameDialog(description, { r000: '' }, reminders, en);
    expect(framed).toMatchObject({
      kind: 'language',
      title: 'Pick one more language',
      sub: "Rogue: Thieves' Cant gives you one",
    });
    const box = walk(framed.elements).filter((e) => e.type === 'edit_text')[0];
    expect(box).toMatchObject({ item_id: 'r000', name: 'Language', placeholder: 'from Rogue' });
    // MPMB's warning keeps its id, so its handler still shows and hides it.
    expect(walk(framed.elements).some((e) => e.item_id === 't000')).toBe(true);
    expect(texts(framed.elements)).toContain("You know Common and Thieves' Cant.");
    // Left empty, MPMB keeps its reminder: the button says that the choice comes later.
    expect(walk(framed.elements).filter((e) => e.type === 'ok')[0]?.ok_name).toBe('Pick later');
  });

  test('an "&" in the app’s own words shows as one "&", as the page draws element texts like Acrobat', () => {
    const framed = frameDialog(languageAsk(), { r000: '' }, { r000: 'from Rogue' }, en);
    const later = walk(framed.elements).filter((e) => String(e.name ?? '').startsWith('You can change it later'))[0];
    expect(acrobatLabel(String(later?.name))).toBe(
      'You can change it later under Build character › Skills & languages.',
    );
  });

  test('the button names what is typed', () => {
    const framed = frameDialog(languageAsk(), { r000: 'Elvish' }, { r000: 'from Rogue' }, en);
    expect(walk(framed.elements).filter((e) => e.type === 'ok')[0]?.ok_name).toBe('Add Elvish');
  });

  test('two boxes: numbered labels, both names on the button, in German too', () => {
    const framed = frameDialog(languageAsk(TWO_BOXES), { r000: 'Elvish', r001: 'Dwarvish' }, {}, de);
    expect(framed.title).toBe('Wähl noch 2 Sprachen');
    expect(texts(framed.elements)).toEqual(expect.arrayContaining(['Sprache 1', 'Sprache 2']));
    expect(walk(framed.elements).filter((e) => e.type === 'ok')[0]?.ok_name).toBe('Elvish und Dwarvish hinzufügen');
    // MPMB's English list of known languages in the German sentence's own "und".
    expect(texts(framed.elements)).toContain("Du sprichst schon Common und Thieves' Cant.");
  });

  test('a value the player typed is never taken for a reminder', () => {
    expect(takeReminders(languageAsk(), { r000: 'Elvish' })).toEqual({});
  });

  test('another question of MPMB’s (tools) keeps MPMB’s words in the frame', () => {
    const tools = languageAsk();
    const regarding = walk(tools.elements).filter((e) => e.item_id === 'txt1')[0];
    if (regarding) regarding.name = 'Tools';
    const framed = frameDialog(tools, {}, {}, en);
    expect(framed).toMatchObject({ kind: 'frame', title: 'Select proficiencies' });
    expect(takeReminders(tools, { r000: 'from Rogue' })).toEqual({});
  });
});

describe('the Changes alert in the app’s words', () => {
  const framed = frameDialog(changesAlert(), {}, {}, en);

  test('"MPMB says", "What changed" and how many parts', () => {
    expect(framed).toMatchObject({
      eyebrow: 'MPMB says',
      title: 'What changed',
      sub: '3 things on the sheet changed with it.',
      kind: 'changes',
    });
    // MPMB's title and its explanation (with the Escape advice) are gone from the body.
    const body = texts(framed.elements).join(' ');
    ['Changes Requiring', 'ESC', 'effected'].forEach((word) => expect(body).not.toContain(word));
  });

  test('XP and HP as numbers, in the app’s words; their buttons and check boxes keep their ids', () => {
    const all = texts(framed.elements);
    expect(all).toEqual(
      expect.arrayContaining([
        'Experience points',
        'Now 300 XP (was 0): level 2 needs 300.',
        'Change XP back to 0',
        'Don’t tell me about XP again',
        'Hit points',
        'Max HP is now 17 (was 10).',
        'See how',
        'Don’t tell me about hit points again',
      ]),
    );
    const ids = walk(framed.elements).map((e) => e.item_id);
    expect(ids).toEqual(expect.arrayContaining(['bXPo', 'chXP', 'bHPc', 'chHP', 'chAS', 'CLOS']));
  });

  test('a part the app doesn’t word keeps MPMB’s text; Close becomes Done', () => {
    expect(texts(framed.elements)).toEqual(
      expect.arrayContaining(['Ability Scores', 'A change to ability scores has been detected.']),
    );
    expect(walk(framed.elements).filter((e) => e.item_id === 'CLOS')[0]?.ok_name).toBe('Done');
  });

  test('an XP text MPMB words differently keeps MPMB’s words (no wrong numbers)', () => {
    const changed = changesAlert();
    const xpText = walk(changed.elements).filter(
      (e) => e.type === 'static_text' && String(e.name).startsWith('The current amount'),
    )[0];
    if (xpText) xpText.name = 'Something new about experience.';
    expect(texts(frameDialog(changed, {}, {}, en).elements)).toContain('Something new about experience.');
  });
});
