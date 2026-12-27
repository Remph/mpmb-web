// Bundles the service into dist/app.cjs (`pnpm build:server`, run as `node server/build.ts`): one CommonJS file
// with its libraries inside, so the webspace needs no npm install and Passenger's require() loads it on any Node.
// Next to it, dist/LICENSES.txt holds the licence of every library that went into the bundle (MIT and Apache-2.0,
// both fine with the GPL; the admin page's fonts under the OFL): all of them ask that their notice travels with
// every copy.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { ADMIN_FONT_FILES } from './admin-fonts.ts';
import { PICTURE_FILES } from './pictures.ts';

const here = dirname(fileURLToPath(import.meta.url));
const MODULES = 'node_modules/';
const SCOPE = '@';

/** "node_modules/.pnpm/mysql2@3.24.6/node_modules/mysql2/lib/x.js" -> its package folder (the last node_modules/…). */
function packageOf(input: string): string | null {
  const at = input.lastIndexOf(MODULES);
  if (at < 0) return null;
  const [first = '', second = ''] = input.slice(at + MODULES.length).split('/');
  const name = first.startsWith(SCOPE) ? `${first}/${second}` : first;
  return input.slice(0, at + MODULES.length) + name;
}

/** The licence text in a package folder (LICENSE, LICENSE.md, license…), or a note when it ships none. */
function licenceOf(folder: string): string {
  const file = readdirSync(folder).find((name) => name.toLowerCase().startsWith('licen'));
  return file ? readFileSync(join(folder, file), 'utf8').trim() : '(no licence file in the package)';
}

/** Git's answer, or '' without git (a downloaded zip of the source). */
function git(...args: string[]): string {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

// The commit /health and /admin name (server/build-info.ts). A bundle built from changed files isn't that commit,
// so it says so: "-modified" (tracked files only; untracked ones are never part of the service).
const head = git('rev-parse', 'HEAD');
const modified = head && git('status', '--porcelain', '--untracked-files=no') ? '-modified' : '';
const commit = head + modified;
const built = new Date().toISOString();

// The admin page's fonts go into the bundle as base64 (server/admin-fonts.ts): the webspace has no node_modules.
const fonts = Object.fromEntries(
  Object.entries(ADMIN_FONT_FILES).map(([name, file]) => [
    name,
    readFileSync(join(here, '..', 'node_modules', file)).toString('base64'),
  ]),
);

// The pages' pictures too (server/pictures.ts).
const pictures = Object.fromEntries(
  Object.entries(PICTURE_FILES).map(([address, file]) => [
    address,
    readFileSync(join(here, '..', file)).toString('base64'),
  ]),
);

const result = await build({
  entryPoints: [join(here, 'main.ts')],
  outfile: join(here, 'dist/app.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  // Plesk offers several Node versions; this keeps the bundle loadable on the oldest one still supported
  // (docs/self-hosting.md says Node 22 or newer).
  target: 'node22',
  legalComments: 'eof',
  metafile: true,
  logLevel: 'info',
  define: {
    __SYNC_COMMIT__: JSON.stringify(commit),
    __SYNC_BUILT__: JSON.stringify(built),
    __ADMIN_FONTS__: JSON.stringify(fonts),
    __PICTURES__: JSON.stringify(pictures),
  },
});

// The fonts' packages too (SIL Open Font License 1.1, which allows bundling them with their notice).
const fontFiles = Object.values(ADMIN_FONT_FILES).map((file) => join(here, '..', 'node_modules', file));
const inputs = [...Object.keys(result.metafile.inputs), ...fontFiles];
const folders = [...new Set(inputs.map(packageOf))].filter((f): f is string => !!f);
const notices = folders.sort().map((folder) => {
  const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    license?: string;
  };
  return `${name} ${version} (${license ?? 'see below'})\n\n${licenceOf(folder)}`;
});
const header =
  'Libraries bundled into app.cjs, MPMB Web sync service (GPL-3.0-or-later, source: github.com/Remph/mpmb-web)';
writeFileSync(join(here, 'dist/LICENSES.txt'), `${header}\n\n${notices.join('\n\n-----\n\n')}\n`);
console.log(`dist/LICENSES.txt: ${folders.length} libraries`);
console.log(`Built from ${commit || 'an unknown commit'} at ${built}: check that /health names it after the upload.`);
