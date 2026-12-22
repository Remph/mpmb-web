// The Lager changes this device made and the service hasn't confirmed yet, kept in localStorage: a page closed or
// reloaded on a bad line sends them the next time it is open. Each keeps the id of its request, by which the service
// applies it once however often it is sent.
import type { KeyValues } from '../sync/account.ts';
import type { Op } from './lager.ts';

export interface Unsent {
  /** The request's id, the same with every try. */
  request: string;
  /** Who made it: another player's code on this device must not send it. */
  player: string;
  /** The campaign whose Lager it changes; null: the player's first one. */
  campaign: number | null;
  ops: Op[];
  /** How many of the player's changes it holds. */
  count: number;
  /** When it was made (ms since 1970). */
  at: number;
}

const KEY = 'mpmb-web.lager-unsent';

/**
 * Older ones are thrown away: "gold to 500" from last month would undo what the group did since. Must stay well under
 * the 30 days the service remembers a request's id (server/lager.ts), or one that did arrive would count again.
 */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

function isUnsent(value: unknown): value is Unsent {
  const entry = value as Unsent | null;
  return (
    typeof entry?.request === 'string' &&
    typeof entry.player === 'string' &&
    (entry.campaign === null || typeof entry.campaign === 'number') &&
    Array.isArray(entry.ops) &&
    typeof entry.count === 'number' &&
    typeof entry.at === 'number'
  );
}

function read(storage: KeyValues | null): Unsent[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter(isUnsent) : [];
  } catch {
    return [];
  }
}

function write(storage: KeyValues | null, entries: readonly Unsent[]): void {
  try {
    if (entries.length) storage?.setItem(KEY, JSON.stringify(entries));
    else storage?.removeItem(KEY);
  } catch {
    // A full or blocked storage: the changes live as long as the page does.
  }
}

/** A player's unsent changes, oldest first. Too old ones, whoever made them, go. */
export function loadUnsent(storage: KeyValues | null, player: string, now: number): Unsent[] {
  const all = read(storage);
  const kept = all.filter((entry) => now - entry.at < KEEP_MS);
  if (kept.length !== all.length) write(storage, kept);
  return kept.filter((entry) => entry.player === player);
}

/** Notes a change, or its newer state. Reads first: another tab may have noted some of its own. */
export function keepUnsent(storage: KeyValues | null, { request, player, campaign, ops, count, at }: Unsent): void {
  const entry = { request, player, campaign, ops, count, at };
  const all = read(storage);
  const known = all.some((other) => other.request === request);
  write(storage, known ? all.map((other) => (other.request === request ? entry : other)) : [...all, entry]);
}

/** Forgets a change: the service has it, or refused it. */
export function dropUnsent(storage: KeyValues | null, request: string): void {
  write(
    storage,
    read(storage).filter((entry) => entry.request !== request),
  );
}
