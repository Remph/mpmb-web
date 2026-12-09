// Feet or metres. The monsters that come with the app are in feet (MPMB's list, SRD 5.2.1); the group writes metres
// (the group's game master's stat blocks, 2026-12-09). The game master picks once for the whole area; metres turn
// 5 ft into 1.5 m, as the German rules do. A monster of the game master's own pasted in feet is shown the same way;
// metres typed stay metres.

export type Units = 'ft' | 'm';

/** 5 ft is 1.5 m at the table. */
const METRES_PER_FOOT = 0.3;
/** Metres are shown to one decimal at most: 1.5 m, 9 m. */
const DECIMALS = 1;

/**
 * A distance in feet: "30 ft", "80/320 ft", "5 feet", "20-foot", "20-ft". Groups: the number or numbers,
 * then "-" when it was joined to the word ("20-foot cone"). A dot after "ft" stays: it may end the sentence.
 * Matches "30 ft" and "80/320 ft" in "Speed 30 ft, range 80/320 ft"; doesn't match "30 gp".
 * Try it: https://regex101.com/?regex=(%5Cd%2B(%3F%3A%5C%2F%5Cd%2B)%3F)(%5Cs*%7C-)(%3F%3Aft%7Cfeet%7Cfoot)(%3F!%5Cp%7BL%7D)&flags=gu&testString=Speed%2030%20ft%2C%20range%2080%2F320%20ft%2C%2030%20gp%2C%20a%2020-foot%20cone
 */
const FEET = /(\d+(?:\/\d+)?)(\s*|-)(?:ft|feet|foot)(?!\p{L})/gu;

/** A number of metres as the language writes it: "1.5" or "1,5". */
const metres = (feet: number, locale: string): string =>
  (feet * METRES_PER_FOOT).toLocaleString(locale, { maximumFractionDigits: DECIMALS });

/** The text with its distances in the units picked: "Speed 30 ft" -> "Speed 9 m". Feet stay as they are. */
export function inUnits(text: string, units: Units, locale: string): string {
  if (units === 'ft') return text;
  return text.replace(FEET, (_, numbers: string) => {
    const converted = numbers
      .split('/')
      .map((n) => metres(Number(n), locale))
      .join('/');
    // A no-break space: "12 m" never splits across two lines.
    return `${converted}\u00a0m`;
  });
}
