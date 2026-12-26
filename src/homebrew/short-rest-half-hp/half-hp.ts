import { readHitPoints } from '../../play/read.ts';
import { applyHealing, hpText, maxNow, tickedDeathSaves } from '../../play/rules.ts';
import type { RestEdits } from '../../play/rules.ts';
import type { FieldViews } from '../../worker/views.ts';

/** Half the maximum hit points back, rounded down; nothing to change at full hit points. */
export function halfHpBack(fields: FieldViews): RestEdits {
  const hp = readHitPoints(fields);
  const healed = applyHealing(hp, Math.floor((hp.max ?? 0) / 2));
  if (healed.current === (hp.current ?? maxNow(hp))) return { values: {}, untick: [] };
  return {
    values: { 'HP Current': hpText(healed.current, hp.max, hp.raised) },
    // Back above 0 hit points: the death saves start over.
    untick: (hp.current ?? 1) === 0 ? tickedDeathSaves(fields) : [],
  };
}
