// The deploy runs a failed browser test once more (.github/workflows/checks.yml). One that passes then doesn't stop
// the upload, but it is a race: in the test, or a real bug that players meet now and then. So that nobody overlooks
// it, this makes a GitHub issue for each such test, or adds a comment to the one that is still open:
//   node tools/flaky-tests.ts <folder with Playwright's JSON reports>
// It runs in the deploy only (the job `report-flaky` in deploy.yml), with GitHub's variables and GITHUB_TOKEN.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

/** The parts of Playwright's JSON report this reads. */
export interface Suite {
  title: string;
  file: string;
  suites?: Suite[];
  specs?: {
    title: string;
    line: number;
    tests: { projectName: string; status: string; results: { errors: { message?: string }[] }[] }[];
  }[];
}
export interface Report {
  suites: Suite[];
}

export interface Flaky {
  /** "dice.spec.ts › a spell attack rolls (chrome)": the same on every run, unlike the line. */
  name: string;
  line: number;
  /** What the failed run said, as plain text. */
  error: string;
}

/** An error message can hold a whole page's worth of retries; an issue holds 65,536 characters. */
const ERROR_MAX = 4_000;

/** The tests that failed and passed when they were repeated. Its describe blocks are part of a test's name. */
export function flakyIn({ suites }: Report): Flaky[] {
  const inside = (suite: Suite, path: readonly string[]): Flaky[] => [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests
        .filter((test) => test.status === 'flaky')
        .map((test) => ({
          name: `${[...path, spec.title].join(' › ')} (${test.projectName})`,
          line: spec.line,
          error: stripVTControlCharacters(
            test.results.flatMap((result) => result.errors.map((error) => error.message ?? '')).join('\n\n'),
          ).slice(0, ERROR_MAX),
        })),
    ),
    ...(suite.suites ?? []).flatMap((inner) => inside(inner, [...path, inner.title])),
  ];
  return suites.flatMap((suite) => inside(suite, [suite.title]));
}

export const titleOf = (flaky: Flaky): string => `Flaky browser test: ${flaky.name}`;

/** The issue's or comment's text; `run` is the run's address. */
export function textOf(flaky: Flaky, run: string, commit: string): string {
  // An error can quote code with ``` in it: the fence is longer than any run of backticks inside.
  const longest = Math.max(2, ...[...flaky.error.matchAll(/`+/g)].map(([ticks]) => ticks.length));
  const fence = '`'.repeat(longest + 1);
  return [
    `Failed in [this deploy](${run}) (${commit}, line ${flaky.line}) and passed when it was repeated, so the deploy went on.`,
    '',
    'This is a race: in the test, or a real bug of the app. Find out which before changing the test (`docs/deploy.md`, "A browser test that passes only on the repeat").',
    '',
    `${fence}text`,
    flaky.error,
    fence,
  ].join('\n');
}

interface Issue {
  number: number;
  title: string;
  body: string | null;
  pull_request?: unknown;
}

/** What to do for one flaky test: a new issue, a comment on the open one, or nothing when this run is in there. */
export function planFor(
  title: string,
  open: readonly Issue[],
  comments: readonly { body?: string }[],
  run: string,
): 'issue' | 'comment' | 'nothing' {
  const issue = open.find((one) => !one.pull_request && one.title === title);
  if (!issue) return 'issue';
  return [issue.body, ...comments.map(({ body }) => body)].some((text) => text?.includes(`(${run})`))
    ? 'nothing'
    : 'comment';
}

/** Every report in the folder and the folders in it (each part of the browser tests hands over one). */
export function reportsIn(folder: string): Report[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(folder, name), 'utf8')) as Report);
}

async function main(): Promise<void> {
  const [folder = 'reports'] = process.argv.slice(2);
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_REPOSITORY_OWNER, GITHUB_RUN_ID, GITHUB_SERVER_URL, GITHUB_SHA } =
    process.env;
  const run = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  const flaky = reportsIn(folder).flatMap(flakyIn);
  console.log(flaky.length ? flaky.map(titleOf).join('\n') : 'No browser test needed its repeat.');
  if (!flaky.length) return;

  async function github<T>(path: string, body?: object): Promise<T> {
    const answer = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
      body: body && JSON.stringify(body),
    });
    if (!answer.ok) throw new Error(`GitHub: ${path}: ${answer.status} ${await answer.text()}`);
    return (await answer.json()) as T;
  }

  // Only the issues this script made: anyone may open one here, and one with such a title would swallow the report.
  const open = await github<Issue[]>('issues?state=open&creator=github-actions%5Bbot%5D&per_page=100');
  for (const one of flaky) {
    const title = titleOf(one);
    const number = open.find((issue) => !issue.pull_request && issue.title === title)?.number;
    const comments = number ? await github<{ body?: string }[]>(`issues/${number}/comments?per_page=100`) : [];
    const text = textOf(one, run, GITHUB_SHA ?? '');
    const plan = planFor(title, open, comments, run);
    // The owner is assigned, so GitHub mails them.
    if (plan === 'issue') await github('issues', { title, body: text, assignees: [GITHUB_REPOSITORY_OWNER] });
    if (plan === 'comment') await github(`issues/${number}/comments`, { body: text });
    console.log(`${title}: ${plan}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
