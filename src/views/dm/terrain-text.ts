// When a terrain effect comes, in words: "every round", "from round 3", "once in round 2".
import type { Terrain } from '../../dm/terrain.ts';
import type { DmTexts } from '../../dm/texts.ts';
import { fill } from '../../i18n.ts';

export function whenText(terrain: Terrain, d: DmTexts): string {
  if (terrain.when === 'every') return d.onEvery;
  return fill(terrain.when === 'from' ? d.onFrom : d.onOnce, { round: terrain.round });
}
