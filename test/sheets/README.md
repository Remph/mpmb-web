# Other sheet types' data (tests only)

The blank v24.2.1 "Colorful - Letter", "Printer Friendly" and "Printer Friendly - Redesign" sheets of MorePurpleMoreBetter's D&D 5.5e
(2024) Character Record Sheet, as `tools/extract-sheet.ts` packs them: field names, field scripts, widgets and
calculation order. GPL-3.0, © Joost Wijnen (morepurplemorebetter), Flapkan Productions, like `vendor/mpmb/`.

Only the tests read them (`test/printer-friendly.test.ts`); the app ships no data of these sheets, because a PDF
brings its own form. Made again for a new release with `node tools/extract-sheet.ts <blank.pdf> test/sheets/<name>.json`.
