// "Your turn" for the sync service stand-in (test/fake-sync.ts), as server/turns.ts answers it, in memory.
// server/offers.test.ts tests the real one; when the two disagree, the real one is right.
import { TURN_KEEP_MS, TURN_LIMITS, type TurnNews } from '../src/turns/protocol.ts';

const OK = 200;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
/**
 * One campaign's turn: "/turns/3" gives 3; "/turns/x" doesn't match.
 * Try it: https://regex101.com/?regex=%5E%5C%2Fturns%5C%2F(%5Cd%2B)%24&testString=%2Fturns%2F3
 */
const TURN_PATH = /^\/turns\/(\d+)$/;

/** What the stand-in lends: the clock, who is who, and each campaign's game master and players. */
export interface TurnHost {
  clock(): number;
  nameOf(player: number): string;
  campaign(id: number): { gm: number | null; players: number[] } | null;
}

/** One campaign's fight as the game master sent it last, by player id. */
export interface FakeTurn {
  campaign: number;
  round: number;
  now: number | null;
  nowName: string;
  next: number | null;
  nextName: string;
  updated: number;
}

interface Answer {
  status: number;
  body: unknown;
}

const answer = (status: number, body: unknown): Answer => ({ status, body });
const refuse = (status: number, error: string): Answer => answer(status, { error });

export class FakeTurns {
  readonly turns: FakeTurn[] = [];
  private readonly host: TurnHost;

  constructor(host: TurnHost) {
    this.host = host;
  }

  route(method: string, path: string, player: number, input: Record<string, unknown>): Answer {
    if (path === '/turns' && method === 'GET') return answer(OK, { turns: this.newsFor(player) });
    const one = TURN_PATH.exec(path);
    if (!one || (method !== 'PUT' && method !== 'DELETE')) return refuse(NOT_FOUND, 'not found');
    const campaign = Number(one[1]);
    const table = this.host.campaign(campaign);
    if (!table || table.gm !== player) return refuse(FORBIDDEN, 'not the game master');
    const at = this.turns.findIndex((turn) => turn.campaign === campaign);
    if (method === 'DELETE') {
      if (at >= 0) this.turns.splice(at, 1);
      return answer(OK, {});
    }
    const turn = this.turnOf(campaign, table.players, input);
    if (typeof turn === 'string') return refuse(BAD_REQUEST, turn);
    this.turns.splice(at >= 0 ? at : this.turns.length, at >= 0 ? 1 : 0, turn);
    return answer(OK, {});
  }

  private turnOf(campaign: number, players: number[], input: Record<string, unknown>): FakeTurn | string {
    const { round } = input;
    if (typeof round !== 'number' || !Number.isSafeInteger(round) || round < 1 || round > TURN_LIMITS.round) {
      return 'bad round';
    }
    const player = (value: unknown): number | null | undefined =>
      value === null || value === undefined ? null : players.find((id) => this.host.nameOf(id) === value);
    const name = (value: unknown): string | undefined =>
      typeof value === 'string' && value.trim().length <= TURN_LIMITS.name ? value.trim() : undefined;
    const [now, next] = [player(input.now), player(input.next)];
    const [nowName, nextName] = [name(input.nowName), name(input.nextName)];
    if (now === undefined || next === undefined) return 'bad player';
    if (nowName === undefined || nextName === undefined) return 'bad name';
    return { campaign, round, now, nowName, next, nextName, updated: this.host.clock() };
  }

  private newsFor(player: number): TurnNews[] {
    const since = this.host.clock() - TURN_KEEP_MS;
    return this.turns
      .filter((turn) => turn.updated > since && (turn.now === player || turn.next === player))
      .filter((turn) => this.host.campaign(turn.campaign)?.players.includes(player))
      .sort((a, b) => a.campaign - b.campaign)
      .map((turn) => {
        const mine = turn.now === player;
        return {
          campaign: turn.campaign,
          round: turn.round,
          state: mine ? 'now' : 'next',
          name: mine ? turn.nowName : turn.nextName,
          after: mine ? '' : turn.nowName,
          updated: turn.updated,
        };
      });
  }
}
