// The character's AC as its button shows it: the stat tile on a laptop, a button in the hit points strip on a phone.
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import type { FieldViews } from '../worker/views.ts';
import { arrowOf, edgeWord } from './edge.ts';
import type { Edge } from './edge.ts';
import { acFromEffects } from './effects.ts';
import type { Effect } from './effects.ts';
import { effectName } from './effect-text.ts';
import { readNumbers } from './read.ts';

export interface AcShown {
  value: string;
  /** "18 (+2 from Shield of Faith)": the AC as the label and the window read it out. */
  spoken: string;
  /** The button's name for screen readers. */
  name: string;
  /** What the effects that are on add to the AC ("+2"), or ''. */
  badge: string;
  /** How enemies roll against the character, and its arrow. */
  edge: Edge;
  arrow: string;
}

/** `double`: the mark counts as double advantage or disadvantage (house rule, edge.ts). */
export function readAc(fields: FieldViews, effects: Effect[], edge: Edge, double: boolean, t: Texts): AcShown {
  const value = readNumbers(fields).armorClass;
  const { bonus, names } = acFromEffects(fields, effects, (effect) => effectName(effect, t));
  const badge = bonus > 0 ? `+${bonus}` : bonus < 0 ? `−${-bonus}` : '';
  const spoken = badge ? `${value}${fill(t.acFromEffects, { bonus: badge, names: names.join(', ') })}` : value;
  return {
    value,
    spoken,
    name: edge
      ? fill(t.acEdgeLabel, { value: spoken, edge: edgeWord(t, edge, double) })
      : fill(t.acTileLabel, { value: spoken }),
    badge,
    edge,
    arrow: edge ? arrowOf(edge, double) : '',
  };
}
