// MPMB's note on a feature's uses, taken apart where it counts them, so the page can draw one dot per use.

export interface UsageCount {
  /** What stands before the number: "regain 1/SR, ". */
  before: string;
  count: number;
  /** What stands after it: "per Long Rest". */
  after: string;
}

/** More dots than this can't be counted at a glance; the number says it better. */
const MOST_DOTS = 6;

// "regain 1/SR, 2× per Long Rest" matches as "regain 1/SR, ", "2" and "per Long Rest"; "40 HP pool" and "1d6× per" don't.
// Try it: https://regex101.com/?regex=%5E(.*%5Cs)%3F(%5Cd%2B)%C3%97%20(per%20.%2B)%24&testString=regain%201%2FSR%2C%202%C3%97%20per%20Long%20Rest
const COUNTED = /^(.*\s)?(\d+)× (per .+)$/;

/** The parts of "2× per Long Rest", or null where the note counts nothing or too much. */
export function usageCount(text: string): UsageCount | null {
  const match = COUNTED.exec(text.trim());
  if (!match) return null;
  const count = Number(match[2]);
  if (count < 1 || count > MOST_DOTS) return null;
  return { before: match[1] ?? '', count, after: match[3] ?? '' };
}
