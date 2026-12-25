// Hides the ammunition on the Combat tab (CombatTab.svelte). The sheet's counters stay as they are.
import { houseRule } from '../house-rule.ts';

export const noAmmo = houseRule({
  key: 'noAmmo',
  texts: {
    en: {
      title: 'No ammunition counting',
      line: 'Hides ammunition on the Combat tab. The sheet keeps its counters, for Fill MPMB PDF too.',
    },
    de: {
      title: 'Munition nicht zählen',
      line: 'Blendet die Munition im Kampf-Reiter aus. Der Bogen behält die Zähler, auch für „MPMB-PDF ausfüllen“.',
    },
  },
});
