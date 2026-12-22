import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

// scripts/ftp-answers.sh decides whether the deploy uploads from this machine or hands over to the next one.
// Bash's /dev/tcp and `timeout` are what it is made of, so it is tested where the deploy runs, not on Windows.
describe.skipIf(process.platform === 'win32')('scripts/ftp-answers.sh', () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  /** A server that says `greeting` to whoever connects, or nothing at all. */
  async function listen(greeting: string): Promise<number> {
    server = createServer((socket) => {
      socket.on('error', () => {}); // the script hangs up without a goodbye
      if (greeting) socket.write(greeting);
    });
    await new Promise<void>((ready) => server!.listen(0, '127.0.0.1', ready));
    return (server.address() as { port: number }).port;
  }

  function ask(env: Record<string, string>): Promise<{ code: number; out: string; err: string }> {
    return new Promise((done) => {
      execFile(
        'bash',
        ['scripts/ftp-answers.sh'],
        { env: { PATH: process.env.PATH, ANSWER_TIMEOUT: '1', ANSWER_PAUSE: '0', ...env } },
        (error, out, err) => done({ code: error ? Number(error.code) : 0, out: out.trim(), err }),
      );
    });
  }
  const askPort = (port: number) => ask({ DEPLOY_HOST: '127.0.0.1', DEPLOY_PORT: String(port) });

  it('says yes to a server that greets', async () => {
    expect(await askPort(await listen('220-Welcome\r\n220 Ready\r\n'))).toMatchObject({ code: 0, out: 'yes' });
  });

  it('says no to a server that takes the connection and stays silent', async () => {
    expect(await askPort(await listen(''))).toMatchObject({ code: 0, out: 'no' });
  });

  it('says no to a server that turns the machine away', async () => {
    expect(await askPort(await listen('421 Too many connections\r\n'))).toMatchObject({ code: 0, out: 'no' });
  });

  it('says no when nothing listens', async () => {
    const port = await listen('');
    await new Promise((closed) => server!.close(closed));
    expect(await askPort(port)).toMatchObject({ code: 0, out: 'no' });
  });

  it('fails without a host, instead of blaming the server', async () => {
    const { code, err } = await ask({});
    expect(code).not.toBe(0);
    expect(err).toContain('DEPLOY_HOST is not set');
  });
});
