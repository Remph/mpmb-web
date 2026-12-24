import { describe, expect, it } from 'vitest';
import { cutAddresses, cutLinks, linkPieces, withAddresses } from './links.ts';
import { textRuns } from './read.ts';

/** A line as RichText shows it: bold in B(), italic in I(), a link as <text -> address>. */
function shown(line: string): string {
  const { text, links } = cutLinks(line);
  return textRuns(text)
    .map((run) => {
      const words = linkPieces(run.text, links)
        .map((piece) => (typeof piece === 'string' ? piece : `<${piece.text} -> ${piece.href}>`))
        .join('');
      return run.bold ? `B(${words})` : run.italic ? `I(${words})` : words;
    })
    .join('');
}

describe('web addresses in notes', () => {
  it('become links, shown without what every address begins with', () => {
    expect(shown('Music: https://www.example.org/watch?v=1 at dusk')).toBe(
      'Music: <example.org/watch?v=1 -> https://www.example.org/watch?v=1> at dusk',
    );
    expect(shown('www.example.org/')).toBe('<example.org -> https://www.example.org/>');
  });

  it('keep the # that a mark on the same line would take', () => {
    expect(shown('#Below:# https://example.org/list#aboleth_xmm and #then# up')).toBe(
      'B(Below:) <example.org/list#aboleth_xmm -> https://example.org/list#aboleth_xmm> and B(then) up',
    );
    expect(shown('#https://example.org/a#b# and *https://example.org*')).toBe(
      'B(<example.org/a#b -> https://example.org/a#b>) and I(<example.org -> https://example.org>)',
    );
  });

  it('stay two links where one follows the other without a space', () => {
    expect(shown('https://example.org/a,[map](https://example.org/b)[www.example.org](https://example.org/c)')).toBe(
      '<example.org/a -> https://example.org/a>,<map -> https://example.org/b><www.example.org -> https://example.org/c>',
    );
  });

  it('end where the sentence goes on', () => {
    expect(shown('‚https://example.org/a‘ or https://example.org…')).toBe(
      '‚<example.org/a -> https://example.org/a>‘ or <example.org -> https://example.org>…',
    );
    expect(shown('(see https://example.org/a_(b)), then')).toBe(
      '(see <example.org/a_(b) -> https://example.org/a_(b)>), then',
    );
    expect(shown('[https://example.org/a]. "https://example.org/b"')).toBe(
      '[<example.org/a -> https://example.org/a>]. "<example.org/b -> https://example.org/b>"',
    );
  });

  it('can have a name', () => {
    expect(shown('Rooms: [The #drowned# chapel](https://example.org/a_(b)#c), 3 of them')).toBe(
      'Rooms: <The drowned chapel -> https://example.org/a_(b)#c>, 3 of them',
    );
    expect(shown('#[Map](www.example.org)#')).toBe('B(<Map -> https://www.example.org>)');
    expect(shown('[](https://example.org/a)')).toBe('<example.org/a -> https://example.org/a>');
    expect(shown('[ ](https://example.org/a)')).toBe('<example.org/a -> https://example.org/a>');
  });

  it('lead nowhere but to the web, and leave everything else alone', () => {
    [
      '[Map](javascript:alert(1))',
      '[Map](data:text/html,x)',
      '[Map]()',
      '[40 HP] (level 5)',
      'https://',
      '5 > 3',
    ].forEach((line) => expect(shown(line)).toBe(line));
  });

  it('answer at once on a hostile text', () => {
    const start = performance.now();
    ['[a](http://', '[a](http://(', 'https://', 'www.a)', '[', '(', '[](www.a'].forEach((piece) =>
      cutLinks(piece.repeat(100_000 / piece.length)),
    );
    cutLinks(`www.a${')'.repeat(100_000)}`);
    cutLinks(`[a](www.${'('.repeat(100_000)}`);
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it('can be put aside while the marks change', () => {
    const { text, addresses } = cutAddresses('#Map:# https://example.org/a#b.');
    expect(withAddresses(text.replaceAll('#', ''), addresses)).toBe('Map: https://example.org/a#b.');
  });
});
