// "Your turn" and "You're next" on the players' devices: what the game master's fight screen sends and what each
// player's device reads. Only whose turn it is goes out; nothing comes back from the sheets. Shared by the service
// (server/turns.ts), its stand-in (test/fake-turns.ts) and the app.

/** A turn not moved on for this long is a fight the game master left open: the players' bars stop showing it. */
export const TURN_KEEP_MS = 2 * 60 * 60 * 1000;

export const TURN_LIMITS = {
  /** A combatant's name as the fight screen shows it ("Goblin Warrior 2", a party name). */
  name: 80,
  /** Rounds beyond this are a typo or an attack, not a fight. */
  round: 9999,
} as const;

/** PUT /turns/:campaign: the game master's fight, after each turn. `now`/`next` are players' names, or null. */
export interface TurnSend {
  round: number;
  /** The player whose character has the turn, or null (a monster's turn, or a party name nobody plays). */
  now: string | null;
  /** Whoever has the turn, as the fight screen names them: the character's party name, or a monster's. */
  nowName: string;
  next: string | null;
  nextName: string;
}

/** GET /turns: this player's news, one per campaign where they have the turn or are next. */
export interface TurnNews {
  campaign: number;
  round: number;
  state: 'now' | 'next';
  /** Their own character's name in the fight. */
  name: string;
  /** Who acts before them ("after the Goblin Boss"); '' when it is their turn. */
  after: string;
  updated: number;
}
