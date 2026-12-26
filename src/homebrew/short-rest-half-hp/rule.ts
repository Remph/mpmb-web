// A short rest also gives back half the maximum hit points. The numbers are in half-hp.ts, and
// parts.ts adds them to the rest.
import { houseRule } from '../house-rule.ts';

export const shortRestHalfHp = houseRule({
  key: 'shortRestHalfHp',
  texts: {
    en: {
      title: 'Short rest heals half',
      line: 'A short rest gives back half your maximum hit points (rounded down); a long rest all of them, as always.',
      restLine: 'House rule: half your maximum hit points come back.',
    },
    de: {
      title: 'Kurze Rast heilt die Hälfte',
      line: 'Eine kurze Rast gibt die Hälfte der maximalen Trefferpunkte zurück (abgerundet), eine lange Rast wie immer alle.',
      restLine: 'Hausregel: die Hälfte deiner maximalen Trefferpunkte kommt zurück.',
    },
  },
});
