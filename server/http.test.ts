import type { IncomingMessage } from 'node:http';
import { describe, expect, test } from 'vitest';
import { addressOf, behindProxyOf } from './http.ts';

const request = (forwarded?: string) =>
  ({ headers: { 'x-forwarded-for': forwarded }, socket: { remoteAddress: '192.0.2.1' } }) as unknown as IncomingMessage;

describe('the caller’s address', () => {
  test.each([undefined, '', '1', 'yes', 'nginx'])('comes from the web server in front: BEHIND_PROXY=%s', (value) => {
    const behind = behindProxyOf({ BEHIND_PROXY: value });
    expect(addressOf(request('198.51.100.1, 203.0.113.7'), behind)).toBe('203.0.113.7');
    expect(addressOf(request(), behind)).toBe('192.0.2.1');
  });

  test.each(['0', 'no', ' False ', 'off'])('is the connection’s own without one: BEHIND_PROXY=%s', (value) => {
    const behind = behindProxyOf({ BEHIND_PROXY: value });
    expect(addressOf(request('203.0.113.7'), behind)).toBe('192.0.2.1');
  });
});
