// The Feats step between a tap and MPMB's answer: the feat's name is in its line at once, while MPMB's list of feats
// (what it knows in each line, which are taken) comes with the engine's answer, on a slow device a good moment later.
import type { FeatInfo } from '../engine/origins.ts';

/** The feat a "Feat Name" line names in full, as the feat picker writes it: "Alert", "Magic Initiate [Cleric]". */
export const featNamed = (feats: FeatInfo[], line: string): FeatInfo | undefined =>
  line ? feats.filter((f) => f.name === line || f.choices.some((c) => c.text === line))[0] : undefined;

/**
 * The feats still on offer. One whose name is in a line already is left out before MPMB's answer says so: it could be
 * taken twice, and once the answer came every row below it moved up under the player's finger.
 */
export const featsOnOffer = (feats: FeatInfo[], lines: string[]): FeatInfo[] =>
  feats.filter((f) => !f.taken && (f.repeats || !lines.includes(f.name)));
