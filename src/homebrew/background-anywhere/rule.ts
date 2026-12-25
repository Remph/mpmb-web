// The background's bonuses go to any abilities. The numbers are in bonus.ts; the Ability scores step (AbilitiesStep.svelte)
// and the guide for new players (src/guide/progress.ts) ask for them.
import { houseRule } from '../house-rule.ts';

export const backgroundAnywhere = houseRule({
  key: 'bgAnywhere',
  texts: {
    en: {
      title: 'Background boosts anywhere',
      line: "A background's +2 and +1 (or three +1) may go to any abilities, not only the three it names. It lands in MPMB's own column, so the PDF has it too.",
      tag: 'House rule: any abilities',
      modes: 'How the background bonus is split',
      split: '+2 and +1',
      three: 'Three +1',
    },
    de: {
      title: 'Hintergrund-Boni frei verteilen',
      line: 'Das +2 und +1 (oder dreimal +1) eines Hintergrunds darf auf beliebige Attribute, nicht nur auf die drei, die er nennt. Es steht in MPMBs eigener Spalte, also auch im PDF.',
      tag: 'Hausregel: beliebige Attribute',
      modes: 'Wie der Hintergrund-Bonus verteilt wird',
      split: '+2 und +1',
      three: 'Dreimal +1',
    },
  },
});
