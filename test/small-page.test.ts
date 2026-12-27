import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ui } from '../src/texts/both.ts';
import { withDefaultTheme } from '../tools/default-theme-plugin.ts';
import { pageToHost, withoutComments } from '../tools/small-page-plugin.ts';

/** From this size on, the host sends a file without the headers of public/.htaccess. */
const HEADERS_LOST_AT = 1024;
/** What the build adds: the script's and the stylesheet's tags with their hashed names, for the source's one tag. */
const BUILT_TAGS = `<script type="module" crossorigin src="./assets/index-12345678.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-12345678.css">`;

describe('the built page', () => {
  it('has no comments, and nothing else changed', () => {
    const page = '<head>\n    <!-- One\n    or two lines -->\n    <title>A</title>\n    <!-- B --> <p>x</p>\n  </head>';
    expect(withoutComments(page)).toBe('<head>\n    <title>A</title> <p>x</p>\n  </head>');
  });

  it('fails the build when it got too big for the host', () => {
    const page = (size: number) => `<!-- ${'c'.repeat(HEADERS_LOST_AT)} -->${'x'.repeat(size)}`;
    expect(pageToHost(page(1000))).toHaveLength(1000);
    expect(() => pageToHost(page(1001))).toThrow('index.html is 1001 bytes');
    // Bytes, as the host counts them.
    expect(() => pageToHost('ä'.repeat(501))).toThrow('index.html is 1002 bytes');
  });

  it('has the title the app gives the start page, so a search result never shows another one', () => {
    expect(readFileSync('index.html', 'utf8')).toContain(`<title>${ui.en.tabTitle}</title>`);
  });

  it('stays well below the size at which the host drops its headers', () => {
    const source = readFileSync('index.html', 'utf8').replace(/<script type="module".*<\/script>/, BUILT_TAGS);
    const built = withoutComments(withDefaultTheme(source, 'campfire'));
    expect(Buffer.byteLength(built)).toBeLessThan(HEADERS_LOST_AT - 200);
  });
});

// Bash and a stand-in for lftp on the PATH, so not on Windows (the deploy runs on Linux).
describe.skipIf(process.platform === 'win32')('scripts/deploy.sh', () => {
  let folder = '';
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'deploy-'));
    mkdirSync(join(folder, 'dist/assets'), { recursive: true });
    mkdirSync(join(folder, 'bin'));
    writeFileSync(join(folder, 'dist/.htaccess'), '');
    writeFileSync(join(folder, 'bin/lftp'), `#!/bin/sh\ncat "$2" >/dev/null\ntouch "${folder}/connected"\n`);
    chmodSync(join(folder, 'bin/lftp'), 0o755);
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  /** Deploys a page of `size` bytes: how it ended, and whether the server was asked for anything. */
  function deploy(size: number): Promise<{ failed: boolean; err: string; connected: boolean }> {
    writeFileSync(join(folder, 'dist/index.html'), 'x'.repeat(size));
    const env = {
      PATH: `${join(folder, 'bin')}${delimiter}${process.env.PATH}`,
      DEPLOY_HOST: 'ftp.example.org',
      DEPLOY_USER: 'app',
      DEPLOY_PASSWORD: 'x',
      DEPLOY_DIR: '/',
    };
    return new Promise((done) => {
      execFile('bash', ['scripts/deploy.sh', join(folder, 'dist')], { env }, (error, _out, err) =>
        done({ failed: Boolean(error), err, connected: existsSync(join(folder, 'connected')) }),
      );
    });
  }

  it('stops before the upload when the page is too big to keep its headers', async () => {
    expect(await deploy(HEADERS_LOST_AT - 1)).toMatchObject({ failed: true, connected: false });
    expect((await deploy(HEADERS_LOST_AT)).err).toContain('index.html is 1024 bytes');
  });

  it('uploads a smaller one', async () => {
    expect(await deploy(800)).toMatchObject({ failed: false, connected: true });
  });
});
