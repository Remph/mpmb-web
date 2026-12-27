// Which campaign's players see the running fight's turns, followed through everything that can end or move them: the
// fight ends, another one begins in its place, its campaign is deleted or takes its characters from another one, or
// "Your turn" is switched off. No screen code here, so the tests drive it with a fight of their own.
import type { Fight } from '../dm/encounter.ts';
import type { TurnSend } from './protocol.ts';
import type { TurnStore } from './turns.svelte.ts';

/** How the fight stands, after each change to it or to what decides where its turns go. */
export interface FightNow {
  fight: Pick<Fight, 'id' | 'turnsAt'> | null;
  /** The last change to the fight came from another tab, which sends its turns. */
  elsewhere: boolean;
  /** The campaign on Sync its turns belong to; null: none. undefined: that can't be said yet. */
  goes: number | null | undefined;
  /** The turn to send there, or null while nothing is to be sent from here. */
  turn: TurnSend | null;
}

export class TurnKeeper {
  /** The fight as it was: where its turns went, and where they belonged as far as this tab knew. */
  private last: { id: string; at: number | null; goes: number | null } | null = null;

  constructor(
    private readonly turns: Pick<TurnStore, 'send' | 'end'>,
    /** Keeps with the running fight where its turns go from now on. */
    private readonly keep: (at: number | null) => void,
  ) {}

  follow({ fight, elsewhere, goes, turn }: FightNow): void {
    this.leave(fight, elsewhere, goes);
    if (!fight) return;
    const was = this.last?.goes ?? null;
    const now = goes === undefined ? was : goes;
    // A fight begun before this was kept: its turns went where they belong, as far as anyone can tell.
    const at = fight.turnsAt === 'unknown' ? (was ?? now) : fight.turnsAt;
    // Only what changed here counts. Two tabs can read different settings, and each would end what the other sends.
    const moved = was !== null && now !== was;
    this.last = { id: fight.id, at, goes: now };
    if (turn && now !== null && (!elsewhere || moved)) {
      if (at !== null && at !== now) void this.turns.end(at);
      this.goTo(fight, now);
      void this.turns.send(now, fight.id, turn);
    } else if (moved && at === was) {
      void this.turns.end(at);
      this.goTo(fight, null);
    }
  }

  private goTo(fight: Pick<Fight, 'turnsAt'>, at: number | null): void {
    if (this.last) this.last.at = at;
    if (fight.turnsAt !== at) this.keep(at);
  }

  /** The fight before is over once there is none, or another: the players' bars go with it. */
  private leave(fight: FightNow['fight'], elsewhere: boolean, goes: FightNow['goes']): void {
    const before = this.last;
    if (!before || before.id === fight?.id) return;
    this.last = null;
    // A fight that another tab began in the same campaign shows its own turns there, and an end sent from here could
    // arrive after the first of them. Otherwise it does no harm to say it in both tabs: the other one may not have heard
    // of the fight before, or what it sent got lost.
    const there = typeof fight?.turnsAt === 'number' ? fight.turnsAt : goes;
    const taken = fight && elsewhere && (there === undefined || there === before.at);
    if (before.at !== null && !taken) void this.turns.end(before.at);
  }
}
