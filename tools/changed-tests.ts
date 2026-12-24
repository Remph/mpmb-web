// Before a merge, the browser tests a pull request adds or changes run several times on GitHub's machines (the job
// `changed-tests` in .github/workflows/checks.yml): a new test that fails one time in three would pass a single run
// and stop a deploy later. This says how often:
//   node tools/changed-tests.ts <commit to compare with>
// It prints `times=5` for the job's later steps; `times=0` when there is nothing to repeat.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** process.argv starts with node and the script path. */
const ARGS_START = 2;
export const MOST_TIMES = 5;
/** Tests the job can run in about 12 minutes; one takes about 5 seconds in Firefox on GitHub's machines. */
export const MOST_RUNS = 150;

/**
 * How often to run each of `tests` tests. A change to a file that many tests use makes that fewer than MOST_TIMES, and
 * below two it isn't worth a job: once is what the browser tests' own jobs do.
 */
export function timesFor(tests: number): number {
  if (!tests) return 0;
  const times = Math.min(MOST_TIMES, Math.floor(MOST_RUNS / tests));
  return times > 1 ? times : 0;
}

/**
 * The number of tests in what `playwright test --list` prints. From "Total: 3 tests in 1 file" it takes 3.
 * Try it: https://regex101.com/?regex=%5ETotal%3A%20(%5Cd%2B)%20tests%3F%20in%20&testString=Total%3A%203%20tests%20in%201%20file
 */
export function countIn(list: string): number {
  const total = /^Total: (\d+) tests? in /m.exec(list)?.[1];
  if (total === undefined) throw new Error(`Playwright's list has no total:\n${list}`);
  return Number(total);
}

function main(): void {
  const [since] = process.argv.slice(ARGS_START);
  if (!since) throw new Error('Which commit to compare with? node tools/changed-tests.ts HEAD^1');
  // Also the tests that import a changed file. Both browsers run the same files, so Firefox's list is enough.
  const { status, stdout, stderr } = spawnSync(
    'pnpm',
    ['exec', 'playwright', 'test', '--list', `--only-changed=${since}`],
    // pnpm is a .cmd file on Windows, which only a shell starts.
    { encoding: 'utf8', shell: process.platform === 'win32' },
  );
  if (status !== 0) throw new Error(`Playwright could not list the changed tests:\n${stdout}\n${stderr}`);
  const tests = countIn(stdout);
  const times = timesFor(tests);
  console.error(`${tests} new or changed browser tests, each ${times} times.`);
  console.log(`times=${times}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
