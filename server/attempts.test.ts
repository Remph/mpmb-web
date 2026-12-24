import { describe, expect, test } from 'vitest';
import { networksOf, triesKey } from './attempts.ts';

describe('the network an address counts for', () => {
  test.each(['203.0.113.7', '::ffff:203.0.113.7', '::FFFF:cb00:7107', '0:0:0:0:0:ffff:203.0.113.7'])(
    'an IPv4 address, however it is written: %s',
    (address) => expect(networksOf(address)).toEqual({ narrow: '203.0.113.7', wide: null }),
  );

  test.each([
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64', '2001:db8:1::/48'],
    ['2001:0DB8:0001:0002::1', '2001:db8:1:2::/64', '2001:db8:1::/48'],
    ['2001:db8::1', '2001:db8:0:0::/64', '2001:db8:0::/48'],
    ['2001:db8:1:2::', '2001:db8:1:2::/64', '2001:db8:1::/48'],
    ['::1', '0:0:0:0::/64', '0:0:0::/48'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64', 'fe80:0:0::/48'],
    // Not IPv4: only the prefix ::ffff: says so.
    ['64:ff9b::203.0.113.7', '64:ff9b:0:0::/64', '64:ff9b:0::/48'],
  ])('an IPv6 address by its /64, and by the /48 around it: %s', (address, narrow, wide) =>
    expect(networksOf(address)).toEqual({ narrow, wide }),
  );

  test.each(['unknown', '', '203.0.113.7:443', '[2001:db8::1]', 'x'.repeat(200)])(
    'anything else counts as it stands: "%s"',
    (address) => expect(networksOf(address)).toEqual({ narrow: address, wide: null }),
  );

  test('one key per network and kind', () => {
    expect(triesKey('login', '2001:db8:1:2::a')).toBe(triesKey('login', '2001:db8:1:2:ffff::b'));
    expect(triesKey('admin', '2001:db8:1:2::a')).toBe('admin:2001:db8:1:2::/64');
    expect(triesKey('login', '::ffff:203.0.113.7')).toBe(triesKey('login', '203.0.113.7'));
  });
});
