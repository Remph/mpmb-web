// Where the ult shows: its card, a tile among the actions if the player put it there, and a line on the print.
import { ruleParts } from '../rule-parts.ts';
import UltCharges from './UltCharges.svelte';
import { ultCharges } from './rule.ts';
import { ultLines } from './ult.ts';

export const ultChargesParts = ruleParts(ultCharges, {
  card: UltCharges,
  tile: (ult, own) => {
    if (ult.kind === 'none') return null;
    const ready = ult.charges >= ult.max;
    return {
      kind: ult.kind,
      name: ult.name || own.ultEditTitle,
      note: ready ? own.ultReady : `${ult.charges}/${ult.max}`,
      noteOnCard: true,
      ready,
      lines: ultLines(ult),
    };
  },
  // A count to write down, like a pool: the charges fill over a fight, too many for circles.
  printRow: (ult, own) => ({
    name: ult.name || own.ultTitle,
    note: ult.name ? own.ultTitle : '',
    left: ult.charges,
    max: ult.max,
  }),
});
