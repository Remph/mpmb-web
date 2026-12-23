// The Feats step between a tap and MPMB's answer: the feat's name is in its line at once, while MPMB's list of feats
// (what it knows in each line, which are taken) comes with the engine's answer, on a slow device a good moment later.
import type { FeatInfo } from '../engine/origins.ts';

/** Whether a "Feat Name" line names this feat in full, as the feat picker writes it: "Alert", "Grappler [Strength]". */
const names = (line: string, feat: FeatInfo): boolean =>
  feat.name === line || feat.choices.some((choice) => choice.text === line);

/**
 * The feat in a line. `known` is the key of the feat MPMB knew there, maybe from before the line's last change. It wins
 * where it fits the line: two feats can share a name (an older book's "Alert"), and only MPMB knows which one it took.
 */
export function featInLine(feats: FeatInfo[], line: string, known: string): FeatInfo | undefined {
  const last = feats.filter((f) => f.key === known)[0];
  return last?.name === line ? last : (feats.filter((f) => names(line, f))[0] ?? last);
}

/**
 * The feats still on offer. One that is in a line already is left out before MPMB's answer says so: it could be
 * taken twice, and once the answer came every row below it moved up under the player's finger.
 */
export const featsOnOffer = (feats: FeatInfo[], lines: string[]): FeatInfo[] =>
  feats.filter((f) => !f.taken && (f.repeats || !lines.some((line) => names(line, f))));
