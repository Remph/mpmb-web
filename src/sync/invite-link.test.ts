import { describe, expect, it } from 'vitest';
import { inviteOf } from './invite-link.ts';

/** As long as a real one (server/codes.ts, newToken), with both marks a base64url token can hold. */
const TOKEN = 'k7Qm2x-V_9sT4wLrB8nYc1ZpD6hKfJ3gXeU5aMoRiE0';

describe('the invite in the address', () => {
  it('reads the link as the admin page makes it', () => {
    expect(inviteOf(`#/join/${TOKEN}`)).toBe(TOKEN);
    expect(inviteOf('#/join/-starts_with_a_dash-')).toBe('-starts_with_a_dash-');
  });

  it.each([
    ['a slash', '/'],
    ['the full stop of its sentence', '.'],
    ['the bracket around it', ')'],
    ['the star of bold text', '*'],
    ['an arrow bracket, escaped', '%3E'],
    ['a space', '%20'],
    ['a space and the next word', '%20Anna'],
    ['a line break and the next line', '%0AAnna'],
    ['an invisible space', '%E2%80%8B'],
    ['a tracking mark', '?utm_source=mail'],
    ['a second tracking mark', '&utm_source=mail'],
    ['half an escape', '%'],
  ])('reads it with %s after it', (_what, extra) => {
    expect(inviteOf(`#/join/${TOKEN}${extra}`)).toBe(TOKEN);
  });

  it.each([
    ['escaped marks', `#/join/${TOKEN.replace('_', '%5F').replace('-', '%2D')}`],
    ['escaped slashes', `#%2Fjoin%2F${TOKEN}`],
    ['a backslash before the "_", as chat apps that read Markdown put it', `#/join/${TOKEN.replace('_', '\\_')}`],
    ['that backslash, escaped', `#/join/${TOKEN.replace('_', '%5C_')}`],
    ['invisible spaces inside, where a long word may wrap', `#/join/${TOKEN.replace('L', '%E2%80%8BL%C2%AD')}`],
    ['a doubled slash', `#/join//${TOKEN}`],
    ['no slash before "join"', `#join/${TOKEN}`],
    ['a capital letter', `#/Join/${TOKEN}`],
  ])('reads it with %s', (_what, hash) => {
    expect(inviteOf(hash)).toBe(TOKEN);
  });

  it('keeps the token as it is: a changed letter is for the service to refuse', () => {
    expect(inviteOf(`#/JOIN/${TOKEN.toUpperCase()}`)).toBe(TOKEN.toUpperCase());
    expect(inviteOf(`#/join/${TOKEN.slice(0, 20)}`)).toBe(TOKEN.slice(0, 20));
  });

  it.each([
    '#/join',
    '#/join/',
    '#join',
    '#/join/%20',
    '#/join/?utm_source=mail',
    '#/join?utm_source=mail',
    '#/join/…',
  ])('knows %s as an invite without its token', (hash) => {
    expect(inviteOf(hash)).toBe('');
  });

  it.each(['', '#', '#/', '#/dm', '#/joiner', '#/join-us', '#/character/join', '#/character/abc/build', '#/dm/join/x'])(
    'is no invite: %j',
    (hash) => {
      expect(inviteOf(hash)).toBeNull();
    },
  );
});
