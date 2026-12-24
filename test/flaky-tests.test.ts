import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { flakyIn, planFor, reportsIn, textOf, titleOf, type Report } from '../tools/flaky-tests.ts';

const RUN = 'https://github.com/Remph/mpmb-web/actions/runs/7';
const ESC = String.fromCharCode(27);

const test = (status: string, ...errors: string[]) => ({
  projectName: 'chrome',
  status,
  results: [{ errors: errors.map((message) => ({ message })) }, { errors: [] }],
});

/** As Playwright 1.66 writes it: a suite per file, the describe blocks as suites inside. */
const report: Report = {
  suites: [
    {
      title: 'dice.spec.ts',
      file: 'dice.spec.ts',
      specs: [
        { title: 'fine', line: 2, tests: [test('expected')] },
        { title: 'red both times', line: 4, tests: [test('unexpected', 'Error: no')] },
        { title: 'shaky', line: 9, tests: [test('flaky', `Error: ${ESC}[31m9${ESC}[39m px under`)] },
      ],
      suites: [
        {
          title: 'on a phone',
          file: 'dice.spec.ts',
          specs: [{ title: 'shaky too', line: 20, tests: [test('flaky', 'first', 'second')] }],
        },
      ],
    },
  ],
};

describe('the browser tests that passed only on the repeat', () => {
  let folder = '';
  afterEach(() => folder && rmSync(folder, { recursive: true, force: true }));

  it('are found with their describe blocks and browser, their errors as plain text', () => {
    expect(flakyIn(report)).toEqual([
      { name: 'dice.spec.ts › shaky (chrome)', line: 9, error: 'Error: 9 px under' },
      { name: 'dice.spec.ts › on a phone › shaky too (chrome)', line: 20, error: 'first\n\nsecond' },
    ]);
    expect(flakyIn({ suites: [] })).toEqual([]);
  });

  it('are read from every part’s report, and a run without any is none', () => {
    folder = mkdtempSync(join(tmpdir(), 'reports-'));
    for (const part of ['chrome-1', 'chrome-2']) {
      mkdirSync(join(folder, part));
      writeFileSync(join(folder, part, 'browser-tests.json'), JSON.stringify(report));
    }
    expect(reportsIn(folder).flatMap(flakyIn)).toHaveLength(4);
    expect(reportsIn(join(folder, 'missing'))).toEqual([]);
  });

  it('name the run and keep an error with code marks in one block', () => {
    const text = textOf({ name: 'a', line: 9, error: 'a ```` b' }, RUN, 'abc1234');
    expect(text).toContain(`[this deploy](${RUN}) (abc1234, line 9)`);
    expect(text.split('\n').slice(-3)).toEqual(['`````text', 'a ```` b', '`````']);
  });

  it('get one issue each, a comment per later run, and nothing twice when a run is repeated', () => {
    const [flaky] = flakyIn(report);
    const title = titleOf(flaky!);
    const issue = { number: 3, title, body: `[this deploy](${RUN})` };
    const other = 'https://github.com/Remph/mpmb-web/actions/runs/71';
    expect(planFor(title, [], [], RUN)).toBe('issue');
    expect(planFor(title, [{ ...issue, pull_request: {} }], [], RUN)).toBe('issue');
    expect(planFor(title, [issue], [], RUN)).toBe('nothing');
    expect(planFor(title, [issue], [], other)).toBe('comment');
    expect(planFor(title, [issue], [{ body: `[this deploy](${other})` }], other)).toBe('nothing');
  });
});
