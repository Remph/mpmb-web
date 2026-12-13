# Older versions of MPMB's sheet

Each folder here is one older release of MPMB's Colorful A4 sheet that the app keeps, so that characters
saved on it still open and can be updated to the current version (see `src/sheet-versions.ts`). When the
release kept the sheet's form (the same fields, scripts and pages; only texts differ), a character moves over
as it is (`src/engine/carry-over.ts`); otherwise MPMB's own "Import from another sheet" moves it
(`src/engine/import-sheet.ts`), which builds the character again and loses changes made by hand.
`test/carry-over.test.ts` says which kind each kept version is.

A folder holds that release's `_functions/` and `_variables/` (MPMB's scripts, unchanged, as in
`vendor/mpmb/` at the time) and `colorful-a4.json` (its blank-sheet data, made by `tools/extract-sheet.ts`).
`node tools/keep-version.ts` copies the current version here; run it before updating to a new release
(see `vendor/README.md`, "Updating"). Same licence and credits as `vendor/mpmb/`.
