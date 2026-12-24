// The buttons over a part's notes: what each types for the game master. Plain text in, a replacement out, so the marks
// have tests (note-marks.test.ts) and the text box does the typing itself, with its own undo.

import { cutAddresses, withAddresses } from '../play/links.ts';

export type NoteMark = 'bold' | 'italic' | 'heading' | 'aloud' | 'speaks' | 'link';

/** Replaces the text from `from` to `to` by `insert`, then selects from `start` to `end`. */
export interface NoteEdit {
  from: number;
  to: number;
  insert: string;
  start: number;
  end: number;
}

/** What "Someone speaks" types in the language on screen: a name to type over, and the quotation marks. */
export interface SpeechWords {
  name: string;
  open: string;
  close: string;
}

/**
 * What stands before a line's text and stays outside of the marks: ">" and the spaces around it.
 * Try it: https://regex101.com/?regex=%5E%5Cs*(%3F%3A%3E%5Cs*)%3F&testString=%3E%20Fog%20lies%20on%20the%20water.
 */
const BEFORE = /^\s*(?:>\s*)?/;
/** A line cut into what stands before its text, the text, and the spaces after it. */
const partsOf = (line: string): [before: string, text: string, after: string] => {
  const before = BEFORE.exec(line)?.[0] ?? '';
  const rest = line.slice(before.length);
  // Not one regex for all three: with a long run of spaces inside a line it tries every one of them as the end.
  const text = rest.trimEnd();
  return [before, text, rest.slice(text.length)];
};

const isAloud = (line: string): boolean => line.trimStart().startsWith('>');
/** Whether one pair of marks holds the whole text; "#Goal:# cross #the lake#" starts and ends with one too. */
const isWrapped = (typed: string, mark: string): boolean => {
  const { text } = cutAddresses(typed);
  return text.length > 2 && text.startsWith(mark) && text.endsWith(mark) && !text.slice(1, -1).includes(mark);
};
/**
 * The whole text in one pair of marks. Those inside go: the first of them would end what the new one begins. A # in a
 * web address is no mark and stays.
 */
const wrapped = (typed: string, mark: string): string => {
  const { text, addresses } = cutAddresses(typed);
  return `${mark}${withAddresses(text.replaceAll(mark, ''), addresses)}${mark}`;
};

/** Bold or italic around the selection, line by line (a mark ends with its line), or taken off again. */
function around(text: string, start: number, end: number, mark: string): NoteEdit {
  if (start === end) return { from: start, to: end, insert: mark + mark, start: start + 1, end: start + 1 };
  // The marks just outside the selection: it was made bold a moment ago, or picked without them.
  if (text[start - 1] === mark && text[end] === mark) {
    const insert = text.slice(start, end);
    return { from: start - 1, to: end + 1, insert, start: start - 1, end: end - 1 };
  }
  const lines = text.slice(start, end).split('\n');
  const written = lines.map((line) => partsOf(line)[1]).filter(Boolean);
  const off = written.length > 0 && written.every((line) => isWrapped(line, mark));
  const insert = lines
    .map((line) => {
      const [before, inner, after] = partsOf(line);
      if (!inner) return line;
      return `${before}${off ? inner.slice(1, -1) : wrapped(inner, mark)}${after}`;
    })
    .join('\n');
  return { from: start, to: end, insert, start, end: start + insert.length };
}

/**
 * A link with a name: the picked words get a place for their address, a picked address a place for its name. A name is
 * one line long, so with several lines picked an empty link comes after them.
 */
function link(text: string, start: number, end: number): NoteEdit {
  const [before, picked, after] = partsOf(text.slice(start, end));
  if (picked.includes('\n')) return link(text, end, end);
  const address = /^(?:https?:\/\/|www\.)\S+$/i.test(picked);
  const insert = `${before}${address ? `[](${picked})` : `[${picked}]()`}${after}`;
  const at = start + before.length + (address || !picked ? 1 : picked.length + 3);
  return { from: start, to: end, insert, start: at, end: at };
}

/** The whole lines the selection touches. */
function linesAt(text: string, start: number, end: number): { from: number; to: number; lines: string[] } {
  const from = start ? text.lastIndexOf('\n', start - 1) + 1 : 0;
  // A selection of whole lines ends at the start of the next one, which isn't meant.
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', last);
  const to = next === -1 ? text.length : next;
  return { from, to, lines: text.slice(from, to).split('\n') };
}

/** A heading is a line that is all bold. */
function heading(line: string): string {
  const inner = partsOf(line)[1];
  return isWrapped(inner, '#') ? inner.slice(1, -1) : wrapped(inner, '#');
}

export function noteEdit(
  mark: NoteMark,
  text: string,
  start: number,
  end: number,
  { name, open, close }: SpeechWords,
): NoteEdit {
  if (mark === 'bold') return around(text, start, end, '#');
  if (mark === 'italic') return around(text, start, end, '*');
  if (mark === 'link') return link(text, start, end);

  const { from, to, lines } = linesAt(text, start, end);
  const empty = lines.every((line) => !partsOf(line)[1]);
  const replace = (insert: string, at: number, until = at): NoteEdit => ({
    from,
    to,
    insert,
    start: from + at,
    end: from + until,
  });
  const each = (change: (line: string) => string): string =>
    lines.map((line) => (partsOf(line)[1] ? change(line) : line)).join('\n');

  if (mark === 'heading') {
    if (empty) return replace('##', 1);
    const insert = each(heading);
    return replace(insert, insert.length);
  }
  if (mark === 'aloud') {
    if (empty) return isAloud(lines[0] ?? '') ? replace('', 0) : replace('> ', 2);
    const off = lines.every((line) => !partsOf(line)[1] || isAloud(line));
    const insert = each((line) => `${off ? '' : '> '}${partsOf(line)[1]}`);
    return replace(insert, insert.length);
  }
  const speech = (line: string): string => `> ${name}: ${open}${partsOf(line)[1]}${close}`;
  const insert = empty ? speech('') : each(speech);
  // The name is selected, to be typed over.
  const at = insert.indexOf(name);
  return replace(insert, at, at + name.length);
}
