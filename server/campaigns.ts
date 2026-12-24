// Groups of players and their campaigns. A group is the people who play together; a campaign inside it has a game
// master (one of the group's players), its players and a Lager of its own. A player may play in several campaigns
// and lead others. The admin sets all of this on the admin page (admin.ts); the app only reads it.
//
// Invite links: the admin makes one for a player and sends it on. Opening it in the app (POST /join) makes the
// player's code on their own device and signs that device in, so the code never passes through the admin. A link
// works once and runs out after INVITE_DAYS; a new one signs out the player's old devices once it is used, like a new
// code did.
import { clearSignInTries, takeSignInTry } from './attempts.ts';
import { hashCode, hashToken, newCode, newToken } from './codes.ts';
import type { Db, Queries } from './db.ts';
import { BAD_REQUEST, FORBIDDEN, isRecord, Refusal, UNAUTHORIZED } from './http.ts';
import { cleanName, type Context, type Device } from './sync.ts';

const INVITE_DAYS = 7;
const HOURS_PER_DAY = 24;
const MS_PER_HOUR = 3_600_000;
const DAY_MS = HOURS_PER_DAY * MS_PER_HOUR;
/** An invite's token: as long as a device's, typed by nobody (it travels in the link). */
const TOKEN_MAX = 100;

export interface CampaignInfo {
  id: number;
  name: string;
  group: string;
  /** The game master's name, '' while none is set. */
  gm: string;
  /** Whether the asking player leads it. */
  leads: boolean;
  /** Its players' names (the game master too, when they also play in it), by name. */
  players: string[];
}

/** What a game master learns of a character: its name and who plays it, nothing else from the sheet. */
export interface CastMember {
  name: string;
  player: string;
}

interface CampaignRow {
  id: number;
  name: string;
  group_name: string;
  gm_player_id: number | null;
  gm_name: string | null;
}

/** The campaigns a player plays in or leads, oldest first. */
async function campaignRows(db: Queries, playerId: number): Promise<CampaignRow[]> {
  return db.rows<CampaignRow>(
    `SELECT c.id, c.name, g.name AS group_name, c.gm_player_id, p.name AS gm_name
     FROM campaigns c JOIN player_groups g ON g.id = c.group_id LEFT JOIN players p ON p.id = c.gm_player_id
     WHERE c.gm_player_id = ? OR EXISTS
       (SELECT 1 FROM campaign_players cp WHERE cp.campaign_id = c.id AND cp.player_id = ?)
     ORDER BY c.id`,
    [playerId, playerId],
  );
}

/** Where this device's player plays or leads, with who else is in each. */
async function campaigns({ db }: Context, device: Device): Promise<{ campaigns: CampaignInfo[] }> {
  const rows = await campaignRows(db, device.playerId);
  const members = rows.length
    ? await db.rows<{ campaign_id: number; name: string }>(
        `SELECT cp.campaign_id, p.name FROM campaign_players cp JOIN players p ON p.id = cp.player_id
         WHERE cp.campaign_id IN (${rows.map(() => '?').join(', ')}) ORDER BY p.name`,
        rows.map((row) => row.id),
      )
    : [];
  return {
    campaigns: rows.map((row) => ({
      id: row.id,
      name: row.name,
      group: row.group_name,
      gm: row.gm_name ?? '',
      leads: row.gm_player_id === device.playerId,
      players: members.filter((m) => m.campaign_id === row.id).map((m) => m.name),
    })),
  };
}

interface CastRow {
  campaign_id: number;
  player_id: number;
  player: string;
  id: string;
}

/** A character's name and campaign as the game master's list needs them. */
interface NameAndCampaign {
  name: string;
  campaign: number | 'none' | null;
}

/**
 * A character's name and campaign from its `meta`, the app's own list entry, which the service otherwise keeps unopened.
 * Whatever isn't as the app writes it reads as "no name" (left out) or "not chosen".
 */
function nameAndCampaign(metaText: string): NameAndCampaign {
  let meta: unknown = null;
  try {
    meta = JSON.parse(metaText);
  } catch {
    // Not JSON at all: no name, so the list goes on without this character.
  }
  if (!isRecord(meta)) return { name: '', campaign: null };
  const { campaign } = meta;
  return {
    name: cleanName(meta.name, ''),
    campaign: campaign === 'none' || typeof campaign === 'number' ? campaign : null,
  };
}

/** List entries read at once: each can hold a picture (up to META_LIMIT, sync.ts), and only two short values stay. */
const ENTRIES_AT_ONCE = 10;
const keyOf = (row: { player_id: number; id: string }) => `${row.player_id}:${row.id}`;

/**
 * The name and campaign of each of these characters, by keyOf. A few at a time: taking the values out in the database
 * (JSON_EXTRACT) is several times slower than reading the entries, and all at once they can fill the memory.
 */
async function namesAndCampaigns(db: Queries, rows: readonly CastRow[]): Promise<Map<string, NameAndCampaign>> {
  // One of these for each campaign its player has a seat in.
  const characters = [...new Map(rows.map((row) => [keyOf(row), row])).values()];
  const found = new Map<string, NameAndCampaign>();
  for (let at = 0; at < characters.length; at += ENTRIES_AT_ONCE) {
    const some = characters.slice(at, at + ENTRIES_AT_ONCE);
    const entries = await db.rows<{ player_id: number; id: string; meta: string }>(
      `SELECT player_id, id, meta FROM characters WHERE ${some.map(() => '(player_id = ? AND id = ?)').join(' OR ')}`,
      some.flatMap((row) => [row.player_id, row.id]),
    );
    entries.forEach((entry) => found.set(keyOf(entry), nameAndCampaign(entry.meta)));
  }
  return found;
}

/**
 * The characters in each of these campaigns, by player, then name. A character is in the campaign its player chose for
 * it; one without a choice is in the player's oldest campaign, as with the Lager (campaignOf). Only those of players
 * with a seat, and not the game master's own (`gm`): who was a player before they led keeps a seat that the admin page
 * doesn't show.
 */
async function castOf(db: Queries, gm: number, ids: number[]): Promise<Map<number, CastMember[]>> {
  const casts = new Map(ids.map((id): [number, CastMember[]] => [id, []]));
  if (!ids.length) return casts;
  const rows = await db.rows<CastRow>(
    `SELECT cp.campaign_id, p.id AS player_id, p.name AS player, c.id
     FROM campaign_players cp JOIN players p ON p.id = cp.player_id
       JOIN characters c ON c.player_id = p.id AND c.deleted = 0
     WHERE cp.player_id <> ? AND cp.campaign_id IN (${ids.map(() => '?').join(', ')}) ORDER BY p.name, c.id`,
    [gm, ...ids],
  );
  const players = [...new Set(rows.map((row) => row.player_id))];
  const oldest = new Map(
    await Promise.all(
      players.map(async (player): Promise<[number, number | undefined]> => [
        player,
        (await campaignRows(db, player))[0]?.id,
      ]),
    ),
  );
  const read = await namesAndCampaigns(db, rows);
  rows.forEach((row) => {
    const { name = '', campaign = null } = read.get(keyOf(row)) ?? {};
    if (name && (campaign ?? oldest.get(row.player_id)) === row.campaign_id) {
      casts.get(row.campaign_id)?.push({ name, player: row.player });
    }
  });
  // sort() is stable, so the players stay in the order the database gave them.
  casts.forEach((cast) => cast.sort((a, b) => (a.player === b.player ? a.name.localeCompare(b.name) : 0)));
  return casts;
}

/**
 * GET /campaigns as the app asks for it: campaigns(), and with each one this player leads the characters in it. An
 * invite link's answers go without them: whoever holds a link that wasn't used yet isn't signed in.
 */
export async function campaignsWithCast(
  context: Context,
  device: Device,
): Promise<{ campaigns: (CampaignInfo & { characters?: CastMember[] })[] }> {
  const { campaigns: list } = await campaigns(context, device);
  const casts = await castOf(
    context.db,
    device.playerId,
    list.filter((campaign) => campaign.leads).map((campaign) => campaign.id),
  );
  return {
    campaigns: list.map((campaign) => {
      const characters = casts.get(campaign.id);
      return characters ? { ...campaign, characters } : campaign;
    }),
  };
}

/** A campaign id as a request names it ("3" in a query, 3 in a body), or null when it names none. */
export function campaignParam(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  // One to nine digits: "3" and "120" pass, "-1", "1e3" and "3 " don't.
  const id = typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : value;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) throw new Refusal(BAD_REQUEST, 'bad campaign');
  return id;
}

/**
 * The campaign whose Lager a request works on: the one it names, if the player plays in it or leads it, else null.
 * A request that names none (an app from before campaigns) gets the player's oldest campaign, which after the update
 * is the one that kept the old Lager.
 */
export async function campaignOf({ db }: Context, device: Device, requested: number | null): Promise<number | null> {
  const rows = await campaignRows(db, device.playerId);
  const found = requested === null ? rows[0] : rows.find((row) => row.id === requested);
  return found?.id ?? null;
}

/** The same, refused with 403 when the player isn't in it. */
export async function campaignFor(context: Context, device: Device, requested: number | null): Promise<number> {
  const campaign = await campaignOf(context, device, requested);
  if (campaign === null) throw new Refusal(FORBIDDEN, 'not in this campaign');
  return campaign;
}

/** An invite link's token (the part after #/join/ in the app), checked for shape only. */
function inviteToken(value: unknown): string {
  // A base64url token (newToken): letters, digits, "-" and "_". "k7Qm2x-V_9" passes, "k7Q m2" and "a/b" don't.
  if (typeof value !== 'string' || !value || value.length > TOKEN_MAX || !/^[\w-]+$/.test(value)) {
    throw new Refusal(BAD_REQUEST, 'bad invite');
  }
  return value;
}

/** A new invite for a player: the token for the link (shown once) and when it runs out. Older ones stop working. */
export async function newInvite(
  db: Queries,
  playerId: number,
  now: number,
): Promise<{ token: string; expires: number }> {
  const token = newToken();
  const expires = now + INVITE_DAYS * DAY_MS;
  await db.change('DELETE FROM invites WHERE player_id = ?', [playerId]);
  await db.change('INSERT INTO invites (token_hash, player_id, created, expires) VALUES (?, ?, ?, ?)', [
    hashToken(token),
    playerId,
    now,
    expires,
  ]);
  return { token, expires };
}

/** When a player's open invite runs out, for the admin page; null when none is open. */
export async function openInvites(db: Queries, now: number): Promise<Map<number, number>> {
  const rows = await db.rows<{ player_id: number; expires: number }>(
    'SELECT player_id, expires FROM invites WHERE expires > ?',
    [now],
  );
  return new Map(rows.map((row) => [row.player_id, Number(row.expires)]));
}

/**
 * Puts a new code in place of everything that let a player in before: an open invite, the old code, and the devices
 * that knew it. Only inside a transaction, so all three count or none. A link opened while the admin makes a code can
 * still meet it in a deadlock (each holds a lock on the invite that the other wants); db.ts then runs the one MySQL
 * ended again.
 */
async function replaceCode(tx: Queries, playerId: number, codeHash: string): Promise<void> {
  await tx.change('DELETE FROM invites WHERE player_id = ?', [playerId]);
  await tx.change('UPDATE players SET code_hash = ? WHERE id = ?', [codeHash, playerId]);
  await tx.change('DELETE FROM devices WHERE player_id = ?', [playerId]);
}

/**
 * A new code for a player, made by the admin instead of by an invite link: for a link that won't open on the
 * player's side. Returned once, for the admin to pass on; the database keeps only its hash.
 */
export async function newPlayerCode(db: Db, playerId: number): Promise<string> {
  const code = newCode();
  const codeHash = await hashCode(code);
  await db.transaction((tx) => replaceCode(tx, playerId, codeHash));
  return code;
}

/**
 * POST /invite {invite}: what an invite link is for, before it is used: whose it is, their campaigns and when it runs
 * out, so the app can say "Join Ashfall" instead of asking blind. Uses nothing up. The token is the secret, like a
 * code, so a wrong one counts as a wrong try (attempts.ts) and a right one clears nothing.
 */
export async function invitePreview(
  context: Context,
  body: Record<string, unknown>,
  address: string,
): Promise<{ player: string; expires: number; campaigns: CampaignInfo[] }> {
  const { db, now } = context;
  await takeSignInTry(db, address, now);
  if (!isRecord(body)) throw new Refusal(BAD_REQUEST, 'bad body');
  const [invite] = await db.rows<{ player_id: number; name: string; expires: number }>(
    `SELECT i.player_id, p.name, i.expires FROM invites i JOIN players p ON p.id = i.player_id
     WHERE i.token_hash = ? AND i.expires > ?`,
    [hashToken(inviteToken(body.invite)), now],
  );
  if (!invite) throw new Refusal(UNAUTHORIZED, 'bad invite');
  const device: Device = { id: 0, playerId: invite.player_id, name: '' };
  return { player: invite.name, expires: Number(invite.expires), ...(await campaigns(context, device)) };
}

/**
 * POST /join {invite, device}: opens an invite link. Makes the player's new code, signs out their old devices, signs
 * this device in, and uses the link up. Answers with the code (shown once, on this device only), the device's token
 * and the player's campaigns. A wrong or used link counts like a wrong code (attempts.ts), so links can't be guessed.
 */
export async function join(
  context: Context,
  body: Record<string, unknown>,
  address: string,
): Promise<{ code: string; token: string; player: string; device: number; campaigns: CampaignInfo[] }> {
  const { db, now } = context;
  await takeSignInTry(db, address, now);
  if (!isRecord(body)) throw new Refusal(BAD_REQUEST, 'bad body');
  const hash = hashToken(inviteToken(body.invite));
  const code = newCode();
  const codeHash = await hashCode(code);
  const token = newToken();
  const done = await db.transaction(async (tx) => {
    const [invite] = await tx.rows<{ player_id: number; name: string }>(
      `SELECT i.player_id, p.name FROM invites i JOIN players p ON p.id = i.player_id
       WHERE i.token_hash = ? AND i.expires > ? FOR UPDATE`,
      [hash, now],
    );
    if (!invite) return null;
    // Uses the link up at once: opened twice at the same moment, it signs in only one of them.
    await replaceCode(tx, invite.player_id, codeHash);
    const { insertId } = await tx.change(
      'INSERT INTO devices (player_id, token_hash, name, created, last_seen) VALUES (?, ?, ?, ?, ?)',
      [invite.player_id, hashToken(token), cleanName(body.device, 'Device'), now, now],
    );
    return { playerId: invite.player_id, player: invite.name, device: insertId };
  });
  if (!done) throw new Refusal(UNAUTHORIZED, 'bad invite');
  await clearSignInTries(db, address);
  const device: Device = { id: done.device, playerId: done.playerId, name: '' };
  return { code, token, player: done.player, device: done.device, ...(await campaigns(context, device)) };
}
