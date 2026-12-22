const pad = (part: number): string => String(part).padStart(2, '0');

/** "2026-11-16", for file names: the local day, not UTC's. A copy saved after midnight in Germany is the new day's. */
export const localDay = (now = new Date()): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(pad).join('-');
