// Slows down guessing: after a few wrong codes (or admin passwords) from one address, that address waits.
// Kept in the database, not in memory, so a restart of the service doesn't wipe the count.
//
// A try is counted before the code is checked, and the count forgotten again when it was right. Counting only
// after a wrong code let a burst through: tries sent at the same moment all passed the check before the first one
// was counted (100 at once got 109 checked instead of 10). Now each request
// adds its own try first, so at most `max` of them in a window get as far as the check.
//
// Signing in (a code or an invite link) counts at up to three widths: the caller's address, for IPv6 also the wider
// network it is in, and everyone together. An IPv6 connection comes with a whole network of addresses (a /64, often
// a /56 or /48), so there the network counts as the address.
import { isIPv6 } from 'node:net';
import type { Db } from './db.ts';
import { Refusal, TOO_MANY } from './http.ts';

/** Wrong tries an address gets before it has to wait. */
export const MAX_FAILURES = 10;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const WINDOW_MINUTES = 15;
/** How long the count lasts, and so the longest wait. */
export const WINDOW_MS = WINDOW_MINUTES * MS_PER_MINUTE;
/** The `attempts.address` column's length (db.ts): a longer key is cut, so an odd address still counts. */
const KEY_MAX = 80;

/** How many tries a key gets in how long. */
export interface Limit {
  max: number;
  windowMs: number;
}

/** Each address's own limit, for codes and admin passwords alike. */
const PER_ADDRESS: Limit = { max: MAX_FAILURES, windowMs: WINDOW_MS };

/**
 * One count for the admin page from everyone together, on top of each address's own. The per-address limit rests on
 * the address the webspace's web server reports (http.ts addressOf); if a hosting change ever let callers choose
 * it, each made-up address would get fresh tries at the admin password. This ceiling still holds then. The cost:
 * someone who sends this many wrong passwords locks the admin out of /admin for up to an hour too.
 */
export const ADMIN_OVERALL: Limit = { max: 20, windowMs: 60 * MS_PER_MINUTE };
/** All sign-in tries from one IPv6 /48 together: several homes or a site, so more than one address gets. */
export const WIDE_NETWORK: Limit = { max: 50, windowMs: WINDOW_MS };
/**
 * All sign-in tries together, so the checks (slow on purpose, codes.ts) can't take up the service. Far above what one
 * line gets under the two limits before this one: a single caller can't use it up and keep the group from signing in.
 * Devices that are signed in already don't come by here.
 */
export const SIGN_IN_OVERALL: Limit = { max: 1000, windowMs: WINDOW_MS };
/** The longest any count still matters; an older one only keeps an IP address for nothing. */
export const LONGEST_WINDOW_MS = Math.max(PER_ADDRESS.windowMs, ADMIN_OVERALL.windowMs, SIGN_IN_OVERALL.windowMs);

/**
 * Deletes the counts that no longer count. A count was only replaced by the same address's next try or deleted by
 * its right one, so the address of a single wrong code stayed in the table for good. The privacy policy on remph.de
 * says it goes within about two hours: app.ts runs this at most once an hour, and it removes what is older than one.
 */
export async function forgetOldTries(db: Db, now: number): Promise<void> {
  await db.change('DELETE FROM attempts WHERE since <= ?', [now - LONGEST_WINDOW_MS]);
}

/** The overall admin count's key: every per-address key has a "kind:" prefix, so this one can't clash with them. */
export const ADMIN_ALL_KEY = 'admin-all';
/** The same for all sign-in tries. */
export const SIGN_IN_ALL_KEY = 'login-all';

interface Row {
  failures: number;
  since: number;
}

const HEX = 16;
/** An IPv6 address has eight groups of four hex digits; its last two can hold an IPv4 address. */
const IPV6_GROUPS = 8;
const GROUPS_IN_64 = 4;
const GROUPS_IN_48 = 3;
const BYTE = 256;
/** "::ffff:1.2.3.4", an IPv4 address written as IPv6: five groups of zeros, then ffff. */
const IPV4_PREFIX = '0:0:0:0:0:ffff';

/** An IPv6 address's eight groups without leading zeros ("2001:db8::1" gives 2001, db8, 0, 0, 0, 0, 0, 1), or null. */
function groupsOf(address: string): string[] | null {
  // "fe80::1%eth0": the part after "%" names the machine's own network card.
  const [plain = ''] = address.split('%');
  if (!isIPv6(plain)) return null;
  // URL writes every IPv6 address the same way: small letters, no leading zeros, "1.2.3.4" at the end as two groups.
  const [head = '', tail] = new URL(`http://[${plain}]`).hostname.slice(1, -1).split('::');
  const before = head ? head.split(':') : [];
  const after = tail ? tail.split(':') : [];
  return [...before, ...Array<string>(IPV6_GROUPS - before.length - after.length).fill('0'), ...after];
}

/**
 * What a caller's tries are counted by, narrow and (IPv6 only) wide: "1.2.3.4" for IPv4, however it is written, and
 * "2001:db8:1:2::/64" and "2001:db8:1::/48" for IPv6. Anything else counts as it stands.
 */
export function networksOf(address: string): { narrow: string; wide: string | null } {
  const groups = groupsOf(address);
  if (!groups) return { narrow: address, wide: null };
  const v4 = groups.slice(-2).map((group) => parseInt(group, HEX));
  if (groups.slice(0, -2).join(':') === IPV4_PREFIX) {
    return { narrow: v4.flatMap((two) => [Math.floor(two / BYTE), two % BYTE]).join('.'), wide: null };
  }
  return {
    narrow: `${groups.slice(0, GROUPS_IN_64).join(':')}::/64`,
    wide: `${groups.slice(0, GROUPS_IN_48).join(':')}::/48`,
  };
}

/** The table's key for an address ("login:1.2.3.4", "login:2001:db8:1:2::/64"), at most KEY_MAX characters. */
export function triesKey(kind: 'login' | 'admin', address: string): string {
  return `${kind}:${networksOf(address).narrow}`.slice(0, KEY_MAX);
}

/**
 * Counts one try for `key` and refuses with 429 when that makes more than `limit.max` in the current window. A
 * count older than the window starts again at one.
 */
export async function takeTry(db: Db, key: string, now: number, limit: Limit = PER_ADDRESS): Promise<void> {
  const id = key.slice(0, KEY_MAX);
  const expired = now - limit.windowMs;
  // MySQL applies the assignments left to right: `failures` is set while `since` still holds the old time, and
  // `since` is only replaced after it, so both IFs look at the old time. The upsert locks the row, so requests at
  // the same moment each add one.
  await db.change(
    `INSERT INTO attempts (address, failures, since) VALUES (?, 1, ?)
     ON DUPLICATE KEY UPDATE
       failures = IF(since <= ?, 1, failures + 1),
       since = IF(since <= ?, ?, since)`,
    [id, now, expired, expired, now],
  );
  // Read after the write: another request may have added its try meanwhile, which can only make this one wait
  // when it needn't, never let one more through.
  await checkCount(db, id, now, limit, limit.max);
}

/** Refuses with 429 while `key` has more than `most` tries in the current window. */
async function checkCount(db: Db, key: string, now: number, limit: Limit, most: number): Promise<void> {
  const [row] = await db.rows<Row>('SELECT failures, since FROM attempts WHERE address = ?', [key]);
  if (!row || row.failures <= most || row.since <= now - limit.windowMs) return;
  const retryAfter = Math.max(1, Math.ceil((row.since + limit.windowMs - now) / MS_PER_SECOND));
  throw new Refusal(TOO_MANY, 'too many tries', { retryAfter });
}

/** The counts a sign-in adds to after the address's own: its wide network's and everyone's. */
function sharedCounts(address: string): [string, Limit][] {
  const { wide } = networksOf(address);
  return [...(wide ? [[`login:${wide}`, WIDE_NETWORK] as [string, Limit]] : []), [SIGN_IN_ALL_KEY, SIGN_IN_OVERALL]];
}

/**
 * Counts one try to sign in from `address` and refuses with 429 when any of its counts is used up. The address's own
 * comes first, so one that has to wait takes nothing from the shared counts; and those are looked at before it, so
 * that no address gets a row of its own while everyone waits.
 */
export async function takeSignInTry(db: Db, address: string, now: number): Promise<void> {
  const shared = sharedCounts(address);
  for (const [key, limit] of shared) await checkCount(db, key, now, limit, limit.max - 1);
  await takeTry(db, triesKey('login', address), now);
  for (const [key, limit] of shared) await takeTry(db, key, now, limit);
}

/**
 * After a right code: forgets the address's own tries, and takes this one off the shared counts again. Those keep the
 * wrong tries of others, or any player could reset them; and a right one left in them would let a player who signs in
 * over and over keep everyone else waiting.
 */
export async function clearSignInTries(db: Db, address: string): Promise<void> {
  await clearTries(db, triesKey('login', address));
  for (const [key] of sharedCounts(address)) {
    await db.change('UPDATE attempts SET failures = failures - 1 WHERE address = ? AND failures > 0', [key]);
  }
}

/** Forgets the tries of `key` after a right one. */
export async function clearTries(db: Db, key: string): Promise<void> {
  await db.change('DELETE FROM attempts WHERE address = ?', [key.slice(0, KEY_MAX)]);
}
