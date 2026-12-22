// Comments say why the code is as it is, for any reader of this public repo. Who asked for it, when, and which mock-up,
// milestone, pull request or review it came from is in the commits; a name in a comment is also a private detail of
// someone. The test reads the comments of every source file and the names of the tests, and lists what has crept in.
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FILES = globSync('{src,server,test,e2e,tools}/**/*.{ts,mts,svelte,css}').sort();

/**
 * Every comment: block, HTML, and "//" at a line's start or after a space, so not the one in "https://". Also not the
 * "/*" in `accept="image/*"`.
 * Try it: https://regex101.com/?regex=%28%3F%3C%21%5B%5Cw%22%27%5D%29%5C%2F%5C*%5B%5Cs%5CS%5D*%3F%5C*%5C%2F%7C%3C%21--%5B%5Cs%5CS%5D*%3F--%3E%7C%28%3F%3C%3D%5E%7C%5Cs%29%5C%2F%5C%2F.*&testString=let%20a%3B%20%2F%2F%20one%0A%2F*%20two%20*%2F%20%22https%3A%2F%2Fx%22%20image%2F*&flags=gm
 */
const COMMENT = /(?<![\w"'])\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(?<=^|\s)\/\/.*/gm;

/**
 * A test's name: "it('waits')", "test.each(…)" has none here. Try it:
 * https://regex101.com/?regex=%5Cb%28%3F%3Ait%7Ctest%7Cdescribe%29%5C%28%5Cs*%28%5B%27%22%60%5D%29%28%3F%3A%5C%5C.%7C%28%3F%21%5C1%29.%29*%5C1&testString=it%28%27waits%27%2C%20%28%29%20%3D%3E%20%7B&flags=g
 */
const TEST_NAME = /\b(?:it|test|describe)\(\s*(['"`])(?:\\.|(?!\1).)*\1/g;

/** What tells a comment's history, each with an example. The owner's GitHub name is fine as part of an address. */
const HISTORY: readonly (readonly [RegExp, string])[] = [
  [/\bNick\b/, 'Nick wanted it'],
  [/(?<!github\.com\/)\bRemph\b(?!\/)/, "Remph's pick"],
  [/\bthe owner\b/, 'as the owner chose'],
  [/\bmock(?:-?ups?\b| [A-Z]\b| round)/i, 'as in mock B'],
  [/\b(?:design|layout|option|pick|picked) [A-D]\b/, 'layout A'],
  [/\bM\d{1,2}\b/, '(M14)'],
  [/\bPRs? \d|(?<![&\w])#[1-9]\d{1,2}\b(?![\da-f;])/, 'see #114'],
  [/\bplaytest/i, 'from the playtest'],
  [/\bfindings? \d|\breview(?: of)? #?\d/i, 'review 3, finding 08'],
  [/\bsession (?:notes? \d|feedback)/i, 'session notes 2026-12-16'],
  [/\bparked item|\broadmap\b|\bas drawn\b/i, 'parked item 18'],
  // A date alone is history; "checked on 2026-12-10" and an example in quotes belong to the code.
  [/(?<!\b(?:on|of) |["\w/-])20\d\d-\d\d-\d\d\b(?!-)/, 'changed (2026-11-08)'],
];

/** Where such a word is something else: the file, and the text it is part of. */
const FINE: Readonly<Record<string, string>> = {
  // The line vendor/README.md has, as an example for its pattern.
  'tools/update-mpmb.ts': '(2026-10-29)',
};

/** A comment as one line, without the addresses of its "Try it" links. */
const oneLine = (text: string): string =>
  text.replace(/https?:\/\/regex101\S*/g, '').replace(/\s+(?:\*\s|\/\/\s)?\s*/g, ' ');

function historyIn(file: string): string[] {
  const code = readFileSync(file, 'utf8');
  const names = /\.(?:test|spec)\./.test(file) ? (code.match(TEST_NAME) ?? []) : [];
  return [...(code.match(COMMENT) ?? []), ...names]
    .map((text) => oneLine(text).replaceAll(FINE[file.replaceAll('\\', '/')] ?? '\0', ''))
    .flatMap((text) =>
      HISTORY.flatMap(([word]) => word.exec(text) ?? []).map((word) => `${file}: "${word}" in ${text}`),
    );
}

describe('comments and test names', () => {
  it('knows project history when it sees it', () => {
    for (const [word, example] of HISTORY) expect(example).toMatch(word);
  });

  it('tell why the code is as it is, not its history', () => {
    // This file's own examples are the words it looks for.
    const found = FILES.filter((file) => !file.endsWith('comment-guard.test.ts')).flatMap(historyIn);
    expect(found).toEqual([]);
  });

  it('reads components and tests', () => {
    expect(FILES.filter((file) => file.endsWith('.svelte')).length).toBeGreaterThan(50);
    expect(FILES.filter((file) => file.endsWith('.test.ts')).length).toBeGreaterThan(50);
  });
});
