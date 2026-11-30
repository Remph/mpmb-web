# Develop

How to work on MPMB Web: commands, where things are, sheet data. Deploy: [deploy.md](deploy.md).

## Commands

Needs Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev            # local server
pnpm test           # unit tests (Vitest)
pnpm check          # type checks
pnpm build          # static build in dist/
pnpm format:check   # Prettier
pnpm e2e            # browser smoke test (Playwright, Firefox; builds first)
pnpm test:db        # the sync service's tests on a real MariaDB/MySQL (server/README.md, "Tests")
```

The smoke test needs Firefox for Playwright once: `pnpm exec playwright install firefox`.

## Where things are

- `vendor/mpmb/`: MPMB's scripts, unchanged (see `vendor/README.md`).
- `src/engine/`: the stand-in for Acrobat's JavaScript API that runs them: fields, events, calculations,
  dialogs, templates. `src/engine/data/colorful-a4.json` is the blank Colorful A4 sheet.
- `src/pdf/`: reads MPMB sheet PDFs (the blank sheet and filled characters).
- `src/worker/`: the engine in a Web Worker, with pop-ups that wait for the user. That needs a
  cross-origin isolated page: `pnpm dev` and `pnpm preview` send the headers, the live site gets them
  from `public/.htaccess`.
- `src/store/`: characters in the browser (IndexedDB), their restore points, and backup files.
- `src/build/` and `src/play/`: what the Build screen and the play view read from the sheet and write
  back, as plain functions with their tests; the `.svelte` files in `src/views/` show them.
- `src/offline/`: the service worker that keeps the built app usable without network: it stores the
  build's files after the first visit, loads the page from the network first (so a new version shows at
  once) and from its copy when there is none. `tools/offline-plugin.ts` builds it into `dist/sw.js` with
  the build's file list. `public/manifest.webmanifest` and the icons (drawn by `node tools/make-icons.ts`
  from `tools/app-icon.svg`) let the iPad add the app to its home screen.
- `src/homebrew/`: house rules the app adds on top of MPMB's sheet, each behind a switch in "Homebrew
  rules" (per browser). They stay in the app and never go into a PDF. Five so far: ult charges, no
  ammunition counting, half hit points on a short rest, background boosts on any ability, double advantage.
- `src/dice/`: the dice (fair crypto random numbers, advantage, the double advantage house rule); the dice
  card and the places that roll are in `src/views/play/`, potions in `src/play/potions.ts`.
- `src/sync/`: the app's side of sync: the code, the device's token, the plan of what to send and fetch,
  leases, clashes (the losing copy becomes a restore point). `src/views/sync/` has the code window and the
  start page's line.
- `src/lager/`: the group's Lager as the app sees it (search, places, the small changes it sends), its panel in
  `src/views/lager/`.
- `server/`: the sync service behind both, on its own subdomain (Node and MySQL on the webspace, not
  uploaded by the deploy). How it works, how to upload it and its tests: `server/README.md`.
- `src/popups/`: the page's side of MPMB's pop-ups (alerts, menus, dialogs) and the app's own questions.
- `src/views/`, `src/App.svelte`, `src/session.svelte.ts`: the pages and what they do.
- `src/look.ts`, `src/app.css`: the themes. Every colour is a token in `app.css`, set by `data-theme` and
  `data-mode` on `<html>` (`public/look.js` sets them before the first paint); components use the tokens,
  never their own colours.
- `test/`: the reference characters (made in Acrobat, SRD only) and the tests that compare the engine
  with them. `test/browser/engine-check.html` runs one of them through the worker in a browser: open it
  under `pnpm dev`. `test/fake-sync.ts` is an in-memory stand-in for the service that the unit and browser
  tests use; `test/sync-real.test.ts` checks the app against the real one.
- `e2e/`: the browser tests (Playwright, Firefox) against a test build: start page, Build screen, play view,
  phones, dice, sync and the Lager (against `e2e/fake-service.ts`), offline use, the worker's lockdown.

## Sheet data

Sheet data from a PDF (Node 22 runs the TypeScript directly):

```sh
node tools/extract-sheet.ts <blank Colorful A4.pdf>            # src/engine/data/colorful-a4.json
node tools/extract-character.ts <filled sheet.pdf> <out.json>  # a character as differences from it
node tools/update-mpmb.ts <upstream checkout>                  # MPMB's newer scripts into vendor/mpmb/
```

How to take a new upstream version: `vendor/README.md`, "Updating".
