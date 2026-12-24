import { describe, expect, it } from 'vitest';
import { newEncounter } from './encounter.ts';
import {
  dayText,
  momentText,
  movedPart,
  newestFirst,
  newPart,
  newSession,
  notePieces,
  plannedCount,
  plannedIn,
  withoutPart,
  withPart,
  type DmSession,
} from './session.ts';

const NOW = new Date('2026-12-22T20:00:00Z');
const session = (title: string, date = '', day = '01'): DmSession => ({
  ...newSession(title, 'Notes', NOW, 'camp:1'),
  date,
  created: `2026-12-${day}T20:00:00.000Z`,
});

describe('a session', () => {
  it('starts with one part to write in', () => {
    expect(newSession('Session 1', 'Notes', NOW, 'camp:1')).toMatchObject({
      campaignId: 'camp:1',
      title: 'Session 1',
      date: '',
      parts: [{ title: 'Notes', text: '', encounters: [] }],
    });
  });

  it('changes, moves and loses its parts', () => {
    const [a, b, c] = ['A', 'B', 'C'].map(newPart) as [ReturnType<typeof newPart>, ReturnType<typeof newPart>, never];
    const three = { ...session('One'), parts: [a, b, c] };
    const titles = (of: DmSession) => of.parts.map((part) => part.title).join('');
    expect(titles(withPart(three, b.id, (part) => ({ ...part, title: 'X' })))).toBe('AXC');
    expect(titles(withPart(three, 'gone', (part) => ({ ...part, title: 'X' })))).toBe('ABC');
    expect(titles(movedPart(three, a.id, 1))).toBe('BAC');
    expect(titles(movedPart(three, b.id, -1))).toBe('BAC');
    expect(titles(movedPart(three, a.id, -1))).toBe('ABC');
    expect(titles(movedPart(three, 'gone', 1))).toBe('ABC');
    expect(titles(withoutPart(three, b.id))).toBe('AC');
  });

  it('is listed newest first, those without a day on top', () => {
    const list = [
      session('played', '2026-12-05', '09'),
      session('old plan', '', '02'),
      session('next', '2027-01-09', '01'),
      session('new plan', '', '03'),
    ];
    expect(newestFirst(list).map((one) => one.title)).toEqual(['new plan', 'old plan', 'next', 'played']);
  });

  it('counts the encounters that are here, each once', () => {
    const [mill, bridge] = ['enc:1', 'enc:2'].map((id) => newEncounter(id, id, NOW, { id: 'camp:1', start: 'all' }));
    const part = { ...newPart('A'), encounters: ['enc:2', 'enc:gone', 'enc:1'] };
    const both = { ...session('One'), parts: [part, { ...newPart('B'), encounters: ['enc:1'] }] };
    expect(plannedIn(part, [mill!, bridge!]).map((encounter) => encounter.id)).toEqual(['enc:2', 'enc:1']);
    expect(plannedCount(both, [mill!, bridge!])).toBe(2);
  });
});

describe('the day of a session', () => {
  const day = (date: string, lang: 'de' | 'en' = 'en') =>
    dayText(date, lang, { played: lang === 'en' ? 'Played {date}' : 'Gespielt: {date}' }, '2026-12-22');

  it('is a day of the week to come, and "played" once it is over', () => {
    expect(day('')).toBe('');
    expect(day('2026-12-22')).toMatch(/^Tue,? 22 December$/);
    expect(day('2027-01-09')).toMatch(/^Sat,? 9 January 2027$/);
    expect(day('2026-12-05')).toBe('Played 5 December');
    expect(day('2026-12-05', 'de')).toBe('Gespielt: 5. Dezember');
  });
});

describe('when a campaign file was saved', () => {
  it('is the day and the time, with the year only when it is another one', () => {
    const now = new Date('2026-12-23T12:00:00');
    expect(momentText('2026-12-16T19:42:00', 'en', now)).toBe('16 December at 19:42');
    expect(momentText('2025-12-16T19:42:00', 'en', now)).toBe('16 December 2025 at 19:42');
    expect(momentText('2026-12-16T19:42:00', 'de', now)).toBe('16. Dezember um 19:42');
  });
});

describe('notes with lines to read aloud', () => {
  it('are cut into text and boxes, with who speaks', () => {
    expect(
      notePieces(
        '#Goal:# cross the lake.\n\n> Fog lies on the water.\n>\n> A rope creaks.\n> Ilsa: "Two silver."\n> She waits.\nThen?',
      ),
    ).toEqual([
      { aloud: false, text: '#Goal:# cross the lake.\n' },
      { aloud: true, who: '', text: 'Fog lies on the water.\n\nA rope creaks.' },
      { aloud: true, who: 'Ilsa', text: '"Two silver."' },
      { aloud: true, who: '', text: 'She waits.' },
      { aloud: false, text: 'Then?' },
    ]);
  });

  it('know the quotation marks people type', () => {
    const who = (line: string) => notePieces(line).map((piece) => (piece.aloud ? piece.who : null));
    expect(who('> Ilsa, die Fährfrau: „Zwei Silber.“')).toEqual(['Ilsa, die Fährfrau']);
    expect(who('>Ilsa: “Two silver.”')).toEqual(['Ilsa']);
    expect(who('> Ilsa : « Deux. »')).toEqual(['Ilsa']);
    expect(who('> The sign says: closed')).toEqual(['']);
    expect(who('> "Ilsa": "Two."')).toEqual(['']);
  });

  it('are nothing without text, and leave a > inside a line alone', () => {
    expect(notePieces('')).toEqual([]);
    expect(notePieces('\n>\n \n')).toEqual([]);
    expect(notePieces('5 > 3')).toEqual([{ aloud: false, text: '5 > 3' }]);
  });
});
