// MPMB's sheet writes its decimals with a point ("0.25", "10.5 m"), whatever language the app speaks; German reads a
// comma. These turn a number into the player's way of writing it where it is shown. The sheet itself keeps the point:
// MPMB calculates with it and the filled PDF carries it. MPMB's rule sentences stay as they are written.

/** A number no language writes without a decimal mark. */
const HALF = 0.5;

/** Whether the language writes decimals with a comma: "0,5" in German, "0.5" in English. */
const usesComma = (locale: string): boolean => HALF.toLocaleString(locale).includes(',');

/** One number box of the sheet, with its unit or without: "0.125 kg" is "0,125 kg" in German. It has no thousands sign. */
export const localNumber = (value: string, locale: string): string =>
  usesComma(locale) ? value.replace('.', ',') : value;

/**
 * The numbers in a measure that the sheet's point changes: a decimal ("5.45" in "5.45 kg", "4.5" in "S:4.5m con") or
 * a thousand ("1,250.5 kg", "1,250 lb"). Not whole numbers ("6/18 m"), a version ("24.2.1"), or what a sheet set to the
 * decimal comma wrote ("5,45 kg", "1.250 kg", "0,125 kg"). Groups: the whole part, then the decimals.
 * Try it: https://regex101.com/?regex=%28%3F%3C%21%5B%5Cd.%2C%5D%29%28%5B1-9%5D%5Cd%7B0%2C2%7D%28%3F%3A%2C%5Cd%7B3%7D%29%2B%7C%5Cd%2B%28%3F%3D%5C.%29%29%28%3F%3A%5C.%28%5Cd%7B1%2C2%7D%29%29%3F%28%3F%21%5B%5Cd.%2C%5D%2A%5Cd%29&flags=g&testString=5.45%20kg%2C%201%2C250%20lb%2C%206%2F18%20m%2C%205%2C45%20kg%2C%2024.2.1
 */
const SHEET_NUMBER = /(?<![\d.,])([1-9]\d{0,2}(?:,\d{3})+|\d+(?=\.))(?:\.(\d{1,2}))?(?![\d.,]*\d)/g;

/** A measure from the sheet as the language writes it: "10.5 m, Fly 4.5 m" is "10,5 m, Fly 4,5 m" in German. */
export function localMeasures(text: string, locale: string): string {
  if (!usesComma(locale)) return text;
  return text.replace(SHEET_NUMBER, (_, whole: string, decimals?: string) => {
    const thousands = whole.replaceAll(',', '.');
    return decimals ? `${thousands},${decimals}` : thousands;
  });
}

/**
 * A decimal comma in a measure: "10,5" in "10,5 m". Not "9 m, 18 m", nor the thousand in "1,250".
 * Try it: https://regex101.com/?regex=%28%5Cd%29%2C%28%3F%3D%5Cd%7B1%2C2%7D%28%3F%21%5Cd%29%29&flags=g&testString=10%2C5%20m%2C%201%2C250%20lb
 */
const DECIMAL_COMMA = /(\d),(?=\d{1,2}(?!\d))/g;

/**
 * A measure from a text box that `localMeasures` filled, as the sheet keeps it: "10,5 m" is "10.5 m" again. A sheet
 * set to the decimal comma (its "Decimal Separator" field) keeps the comma, and so does a language without one.
 */
export const sheetMeasures = (text: string, locale: string, separator: string): string =>
  usesComma(locale) && separator !== 'comma' ? text.replace(DECIMAL_COMMA, '$1.') : text;
