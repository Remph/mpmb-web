// Double advantage and disadvantage: three d20. The marks are in src/play/edge.ts, beside the plain ones they add to,
// and the dice in src/dice/dice.ts. Whether they count is asked once, in marks.ts.
import { houseRule } from '../house-rule.ts';

export const doubleEdge = houseRule({
  key: 'doubleEdge',
  texts: {
    en: {
      title: 'Double advantage and disadvantage',
      line: 'A roll can also have double advantage or disadvantage: three d20, keep the highest or the lowest. The PDF only knows plain advantage and disadvantage and shows that.',
    },
    de: {
      title: 'Doppelter Vorteil und Nachteil',
      line: 'Ein Wurf kann auch doppelten Vorteil oder Nachteil haben: drei W20, der höchste oder niedrigste zählt. Das PDF kennt nur einfachen Vorteil und Nachteil und zeigt den.',
    },
  },
});
