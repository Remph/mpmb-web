import { describe, expect, it } from 'vitest';
import { noteEdit, type NoteMark } from './note-marks.ts';

const WORDS = { name: 'Name', open: '„', close: '“' };

/** A text with the selection as [ ] (or | for the caret), a button pressed, and the text and selection after it. */
function press(mark: NoteMark, marked: string): string {
  const caret = marked.indexOf('|');
  const start = caret >= 0 ? caret : marked.indexOf('[');
  const end = caret >= 0 ? caret : marked.indexOf(']') - 1;
  const text = marked.replace(/[[\]|]/g, '');
  const edit = noteEdit(mark, text, start, end, WORDS);
  const after = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  return edit.start === edit.end
    ? `${after.slice(0, edit.start)}|${after.slice(edit.start)}`
    : `${after.slice(0, edit.start)}[${after.slice(edit.start, edit.end)}]${after.slice(edit.end)}`;
}

describe('the link button', () => {
  /** The text after it, with | for the caret; `press` can't be used, as the link's own brackets are its selection. */
  const pressed = (text: string, picked: string): string => {
    const start = text.indexOf(picked);
    const { from, to, insert, start: caret } = noteEdit('link', text, start, start + picked.length, WORDS);
    const after = text.slice(0, from) + insert + text.slice(to);
    return `${after.slice(0, caret)}|${after.slice(caret)}`;
  };

  it('asks for the address of the picked words, and for the name of a picked address', () => {
    expect(pressed('Rooms: the chapel ', 'the chapel ')).toBe('Rooms: [the chapel](|) ');
    expect(pressed('> Fog lies.', '> Fog lies.')).toBe('> [Fog lies.](|)');
    expect(pressed('https://example.org', 'https://example.org')).toBe('[|](https://example.org)');
    expect(pressed('', '')).toBe('[|]()');
  });

  it('leaves several lines as they are', () => {
    expect(pressed('a\nb', 'a\nb')).toBe('a\nb[|]()');
  });
});

describe('the formatting buttons', () => {
  it('put bold and italic around what is picked, and take them off again', () => {
    expect(press('bold', 'The [bell] rings')).toBe('The [#bell#] rings');
    expect(press('bold', 'The [#bell#] rings')).toBe('The [bell] rings');
    expect(press('bold', 'The #[bell]# rings')).toBe('The [bell] rings');
    expect(press('italic', 'The [bell ]rings')).toBe('The [*bell* ]rings');
    expect(press('italic', 'The |')).toBe('The *|*');
  });

  it('mark each line on its own, and leave the > in front', () => {
    expect(press('bold', '[> Fog.\n\nA rope.]')).toBe('[> #Fog.#\n\n#A rope.#]');
    expect(press('bold', '[> #Fog.#\n\n#A rope.#]')).toBe('[> Fog.\n\nA rope.]');
  });

  it('take in what is marked already, instead of turning the marks inside out', () => {
    expect(press('bold', '[#Goal:# cross #the lake#]')).toBe('[#Goal: cross the lake#]');
    expect(press('italic', '[*DC 12* or *DC 15*]')).toBe('[*DC 12 or DC 15*]');
    expect(press('heading', '#Goal:# cross #the lake#|')).toBe('#Goal: cross the lake#|');
  });

  it('answer at once on a long run of spaces', () => {
    const line = `a${' '.repeat(90_000)}b`;
    const start = performance.now();
    expect(noteEdit('heading', line, 0, 0, WORDS).insert).toBe(`#${line}#`);
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it('make a line a heading and back', () => {
    expect(press('heading', 'a\nThe #old| mill#\nb')).toBe('a\n#The old mill#|\nb');
    expect(press('heading', '#The mill#|')).toBe('The mill|');
    expect(press('heading', 'a\n|')).toBe('a\n#|#');
    expect(press('heading', '|')).toBe('#|#');
    expect(press('heading', '|\nb')).toBe('#|#\nb');
  });

  it('leave a web address whole', () => {
    expect(press('bold', '[see https://example.org/a#b now]')).toBe('[#see https://example.org/a#b now#]');
    expect(press('bold', '[#see https://example.org/a#b now#]')).toBe('[see https://example.org/a#b now]');
    expect(press('heading', 'https://example.org/a#b|')).toBe('#https://example.org/a#b#|');
  });

  it('make a line a heading and back again around an address', () => {
    expect(press('heading', '#https://example.org/a#b#|')).toBe('https://example.org/a#b|');
  });

  it('make lines read aloud and back', () => {
    expect(press('aloud', 'Fog| lies.')).toBe('> Fog lies.|');
    expect(press('aloud', '[Fog.\n> A rope.\n]b')).toBe('> Fog.\n> A rope.|\nb');
    expect(press('aloud', '> Fog.|')).toBe('Fog.|');
    expect(press('aloud', '|')).toBe('> |');
    expect(press('aloud', '> |')).toBe('|');
  });

  it('let someone speak, with the name ready to be typed over', () => {
    expect(press('speaks', '|')).toBe('> [Name]: „“');
    expect(press('speaks', 'a\n> Zwei Silber.|')).toBe('a\n> [Name]: „Zwei Silber.“');
  });
});
