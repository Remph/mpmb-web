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

  it('make a line a heading and back', () => {
    expect(press('heading', 'a\nThe #old| mill#\nb')).toBe('a\n#The old mill#|\nb');
    expect(press('heading', '#The mill#|')).toBe('The mill|');
    expect(press('heading', 'a\n|')).toBe('a\n#|#');
    expect(press('heading', '|')).toBe('#|#');
    expect(press('heading', '|\nb')).toBe('#|#\nb');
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
