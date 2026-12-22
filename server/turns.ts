// "Your turn" and "You're next" (src/turns/protocol.ts): the game master's fight screen sends whose turn it is in a
// campaign after each turn, and each player's device asks whether that is them. One row per campaign; the players
// see only their own news.
import { TURN_KEEP_MS, TURN_LIMITS, type TurnNews } from '../src/turns/protocol.ts';
import { BAD_REQUEST, FORBIDDEN, isRecord, Refusal } from './http.ts';
import type { Context, Device } from './sync.ts';

interface TurnRow {
  campaign_id: number;
  round: number;
  now_player_id: number | null;
  now_name: string;
  next_player_id: number | null;
  next_name: string;
  updated: number;
}

/** GET /turns: where this player has the turn or is next, in the campaigns they play in. */
export async function myTurns({ db, now }: Context, device: Device): Promise<{ turns: TurnNews[] }> {
  const rows = await db.rows<TurnRow>(
    `SELECT t.campaign_id, t.round, t.now_player_id, t.now_name, t.next_player_id, t.next_name, t.updated FROM turns t
     JOIN campaign_players cp ON cp.campaign_id = t.campaign_id AND cp.player_id = ?
     WHERE t.updated > ? AND (t.now_player_id = ? OR t.next_player_id = ?) ORDER BY t.campaign_id`,
    [device.playerId, now - TURN_KEEP_MS, device.playerId, device.playerId],
  );
  return {
    turns: rows.map((row) => {
      const mine = row.now_player_id === device.playerId;
      return {
        campaign: row.campaign_id,
        round: row.round,
        state: mine ? 'now' : 'next',
        name: mine ? row.now_name : row.next_name,
        after: mine ? '' : row.now_name,
        updated: Number(row.updated),
      };
    }),
  };
}

/** The campaign's number from the path; the caller must be its game master. */
async function led({ db }: Context, device: Device, id: string): Promise<number> {
  const campaign = Number(id);
  const [row] = Number.isSafeInteger(campaign)
    ? await db.rows<{ id: number }>('SELECT id FROM campaigns WHERE id = ? AND gm_player_id = ?', [
        campaign,
        device.playerId,
      ])
    : [];
  if (!row) throw new Refusal(FORBIDDEN, 'not the game master');
  return campaign;
}

function nameOf(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length > TURN_LIMITS.name) throw new Refusal(BAD_REQUEST, 'bad name');
  return value.trim();
}

/**
 * PUT /turns/:campaign {round, now, nowName, next, nextName}: the game master's fight after a turn. `now` and
 * `next` are names of the campaign's players (or null); anyone else is refused, so a device can't be told it is
 * someone else's turn.
 */
export async function sendTurn(
  context: Context,
  device: Device,
  id: string,
  body: Record<string, unknown>,
): Promise<{}> {
  const campaign = await led(context, device, id);
  if (!isRecord(body)) throw new Refusal(BAD_REQUEST, 'bad body');
  const round = body.round;
  if (typeof round !== 'number' || !Number.isSafeInteger(round) || round < 1 || round > TURN_LIMITS.round) {
    throw new Refusal(BAD_REQUEST, 'bad round');
  }
  const seated = await context.db.rows<{ id: number; name: string }>(
    `SELECT p.id, p.name FROM campaign_players cp JOIN players p ON p.id = cp.player_id WHERE cp.campaign_id = ?`,
    [campaign],
  );
  const player = (value: unknown): number | null => {
    if (value === null || value === undefined) return null;
    const found = seated.find((one) => one.name === value);
    if (!found) throw new Refusal(BAD_REQUEST, 'bad player');
    return found.id;
  };
  const values = [player(body.now), nameOf(body.nowName), player(body.next), nameOf(body.nextName)];
  const row = [round, ...values, context.now];
  await context.db.change(
    `INSERT INTO turns (campaign_id, round, now_player_id, now_name, next_player_id, next_name, updated)
     VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE round = ?, now_player_id = ?, now_name = ?,
       next_player_id = ?, next_name = ?, updated = ?`,
    [campaign, ...row, ...row],
  );
  return {};
}

/** DELETE /turns/:campaign: the fight ended; the players' bars go away. */
export async function endTurns(context: Context, device: Device, id: string): Promise<{}> {
  const campaign = await led(context, device, id);
  await context.db.change('DELETE FROM turns WHERE campaign_id = ?', [campaign]);
  return {};
}
