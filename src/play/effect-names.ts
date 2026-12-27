// Names for a new effect, from what the sheet's action rows say can be started: MPMB writes "Rage (start/extend)" or
// "Boots of Speed (start/stop)" for what stays on for a while, which is what an effect is for.
import type { FieldViews } from '../worker/views.ts';
import { readActionList } from './actions.ts';
import { MAX_NAME } from './effects.ts';

// A row's note that says the action starts something: "start", "Start", "start/stop"; not "end", "restart" or "starlight".
// Try it: https://regex101.com/?regex=%5Estart%5Cb&flags=i&testString=start%2Fextend
const STARTS = /^start\b/i;

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What the sheet can start and no effect is named after yet, in the sheet's order, each name once. */
export function namesToStart(fields: FieldViews, taken: readonly string[]): string[] {
  const { action, bonusAction, reaction } = readActionList(fields);
  return [...action, ...bonusAction, ...reaction]
    .filter((item) => STARTS.test(item.note))
    .map((item) => item.name.slice(0, MAX_NAME).trim())
    .filter((name, i, all) => all.findIndex((other) => same(other, name)) === i)
    .filter((name) => !taken.some((other) => same(other, name)));
}
