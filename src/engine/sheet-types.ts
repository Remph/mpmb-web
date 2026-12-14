// MPMB's other sheet types for the 2024 rules, which the app reads and fills besides the Colorful A4 sheet
// it runs on (Nick, 2026-12-14: the two Printer Friendly sheets, then Colorful Letter). All of them run the
// same scripts and share most field names, but each has its own layout, so a character moves between them
// with MPMB's own "Import from another sheet", as a player does in Acrobat (import-sheet.ts). The app ships
// no data of these sheets: a filled PDF brings its own form, and so does the blank one a player fills.
import { SHEET_ID } from './sheet-id.ts';

/**
 * The document info's SheetType of MPMB's other sheets. Colorful Letter has A4's fields minus about a hundred
 * (fewer rows), so it is a type of its own for MPMB's import too.
 */
export const OTHER_SHEET_TYPES = ['Colorful - Letter', 'Printer Friendly', 'Printer Friendly - Redesign'] as const;

/** Whether a sheet type is one the app moves characters to and from (not the one it runs on). */
export const isOtherSheetType = (type: string | undefined): boolean =>
  (OTHER_SHEET_TYPES as readonly string[]).includes(type ?? '');

/** Whether the app reads and fills this sheet type at all. */
export const isKnownSheetType = (type: string | undefined): boolean => type === SHEET_ID.type || isOtherSheetType(type);
