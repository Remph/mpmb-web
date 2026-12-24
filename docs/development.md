# Develop

How to work on MPMB Web: commands, where things are, sheet data. Deploy: [deploy.md](deploy.md).

## Commands

Needs Node 26 (`.node-version`) and pnpm 10 (the exact version is in `package.json`, "packageManager").

```sh
pnpm install
pnpm dev            # local server
pnpm test           # unit tests (Vitest)
pnpm check          # type checks
pnpm build          # static build in dist/
pnpm format:check   # Prettier
pnpm e2e            # browser smoke test (Playwright, Firefox; builds first)
pnpm e2e:chrome     # the same tests in Chrome (the full Chromium)
pnpm e2e:both       # both browsers side by side, one test at a time in each
pnpm e2e:slow       # the same in slow mode, each test three times (below)
pnpm test:db        # the sync service's tests on a real MariaDB/MySQL (server/README.md, "Tests")
pnpm dlx knip       # code nothing uses (knip.json); not a check for every change
```

The browser tests need their browsers once: `pnpm exec playwright install firefox` and
`pnpm exec playwright install --no-shell chromium`. All e2e commands use the same port, so run one after the other. For
both browsers use `pnpm e2e:both`: about 15 minutes where the two commands one after the other take about 20 (4 processors).
On a machine with fewer than 4, or one that is busy with other work, run them one after the other. GitHub runs both on every
pull request and in every deploy ([deploy.md](deploy.md)).

### Slow mode

Some flaky browser tests fail only on a slow machine, like the deploy's runner: a tap after a pick before
the engine's numbers moved the row, a load that overwrote a change made while the database still opened, a file sent
to the start page before the DM view showed. `pnpm e2e:slow` makes those races likely on any machine. It runs
periodically and after any workflow fails after a deploy, not for every pull request (`CLAUDE.md`, "Checks"):

- `vite.slow.config.ts` builds the app into `dist-slow/` with one more script, `e2e/slow-mode/browser.ts`, loaded
  before the app. It tells the app late that an IndexedDB database is open (0 to 1.5 s), and hands it each engine
  answer late, in order (0 to 250 ms). Every delay is drawn anew, so each run tries another order.
- `playwright.slow.config.ts` runs the whole suite on that build, each test three times, two browsers at once, no
  retries, with twice the normal wait for each expect. `e2e/slow-mode/active.slow.ts` checks that the delays are really on.
- A summary for scripts lands in `test-results/slow-mode.json`.

Settings, all optional:

```sh
E2E_REPEAT=5 pnpm e2e:slow                 # each test five times (or: pnpm e2e:slow --repeat-each 5)
E2E_SLOW_STORAGE_MS=3000 pnpm e2e:slow     # storage up to 3 s late
E2E_SLOW_ENGINE_MS=500 pnpm e2e:slow       # each engine answer up to 0.5 s late
E2E_WORKERS=1 pnpm e2e:slow                # one browser at a time, like pnpm e2e
pnpm e2e:slow e2e/smoke.spec.ts -g "older sheet" --repeat-each 10   # one test, ten times
```

A test that fails in only some runs is flaky. Before fixing it, find the race (a probe that holds back the one answer
the test waits for), then fix the app or the test's wait: wait for something
only the engine's answer or the opened store shows, never for a fixed time.

## Where things are

- `vendor/mpmb/`: MPMB's scripts, unchanged (see `vendor/README.md`).
- `src/engine/`: the stand-in for Acrobat's JavaScript API that runs them: fields, events, calculations,
  dialogs, templates. `src/engine/data/colorful-a4.json` is the blank Colorful A4 sheet.
- `src/pdf/`: reads MPMB sheet PDFs (the blank sheet and filled characters).
- `src/worker/`: the engine in a Web Worker, with pop-ups that wait for the user. That needs a
  cross-origin isolated page: `pnpm dev` and `pnpm preview` send the headers, the live site gets them
  from `public/.htaccess`.
- `src/store/`: characters in the browser (IndexedDB), their restore points, and backup files. `idb.ts` has the
  requests and transactions as promises, for every database the app keeps; `keep.ts` asks the browser not to clear them.
- `src/build/` and `src/play/`: what the Build screen and the play view read from the sheet and write
  back, as plain functions with their tests; the `.svelte` files in `src/views/` show them.
- `src/views/print/`: the app's own print layout (the character on A4, in the app's look) and "Fill MPMB PDF". What goes
  on paper is worked out in `src/play/print.ts`.
- `src/guide/`: the guide for new players on the Build screen: which steps a character gets, when one counts as done,
  what the browser remembers. Its cards are in `src/views/build/guide/`.
- `src/dm/`: the DM view, the game master's area at `#/dm`: campaigns with their party, sessions, encounters (NPCs,
  treasure, terrain), own monsters with phases and pictures, and the fight. The rules are plain functions with their
  tests (`campaign.ts`, `session.ts`, `encounter.ts`, `terrain.ts`, `phases.ts`, …), the `.svelte.ts` files are the
  area's state, and `src/views/dm/` shows it. It has databases of its own: `store.ts` for what is prepared and the
  running fight, `picture-store.ts`, `script-store.ts`; `file.ts` is the campaign file, `file-changes.ts` what loading one
  would replace. `sync-campaign.ts` says which campaign on Sync a fight belongs to: where its loot, its hand-outs and
  "Your turn" go. `src/dm/data/` holds the SRD's monsters.
- `src/offline/`: the service worker that keeps the built app usable without network: it stores the
  build's files after the first visit, loads the page from the network first (so a new version shows at
  once) and from its copy when there is none. `tools/offline-plugin.ts` builds it into `dist/sw.js` with
  the build's file list. `public/manifest.webmanifest` and the icons (drawn by `node tools/make-icons.ts`
  from `tools/app-icon.svg`, Delapouite's d20 from game-icons.net with its numbers left out) let the iPad add the app to
  its home screen.
- `src/homebrew/`: house rules the app adds on top of MPMB's sheet, each behind a switch in "Homebrew
  rules" (per browser). They stay in the app and never go into a PDF. Five so far: ult charges, no
  ammunition counting, half hit points on a short rest, background boosts on any ability, double advantage.
- `src/dice/`: the dice (fair crypto random numbers, advantage, the double advantage house rule); the dice
  card and the places that roll are in `src/views/play/`, potions in `src/play/potions.ts`.
- `src/sync/`: the app's side of sync: the code, the device's token, the plan of what to send and fetch,
  leases, clashes (the losing copy becomes a restore point). `src/views/sync/` has the code window and the
  start page's sync slab.
- `src/start/`: the start page's line-up of characters: how the slabs fill the rows, a class's emblem, the full
  portraits it keeps while the page is open. Its parts are in `src/views/start/`, the page is
  `src/views/CharacterList.svelte`. The emblems are drawn by people, from game-icons.net (CC BY 3.0); add one through
  `tools/make-picture-icons.ts` with its artist.
- `src/lager/`: the group's Lager as the app sees it (search, places, the small changes it sends), its panel in
  `src/views/lager/`.
- `src/news/`: the one question an open page asks the service every few seconds (hand-outs, "Your turn", the open
  Lager's version); `src/offers/`, `src/turns/` and `src/lager/` each take their part of the answer.
- `server/`: the sync service behind all of it, on its own subdomain (Node and MySQL or MariaDB; the app's
  deploy doesn't upload it). How it works, how to upload it and its tests: `server/README.md`.
- `src/popups/`: the page's side of MPMB's pop-ups (alerts, menus, dialogs) and the app's own questions.
- `src/views/`, `src/App.svelte`: the pages. `src/session.svelte.ts` is the one object they call for everything they do
  with characters; its parts (import, restore points, opening, the open sheet, files) are the layers in `src/session/`.
- `src/look.ts`, `src/app.css`: the themes. Every colour is a token in `app.css`, set by `data-theme` and
  `data-mode` on `<html>` (`public/look.js` sets them before the first paint); components use the tokens,
  never their own colours.
- `test/stored-campaigns/`: campaigns exactly as the app stored them, one sample per format, and what to do when the
  format changes (`README.md` there). `node tools/make-dm-samples.ts` makes the samples of a new one.
- `test/`: the reference characters (made in Acrobat, SRD only) and the tests that compare the engine
  with them. `test/browser/engine-check.html` runs one of them through the worker in a browser: open it
  under `pnpm dev`. `test/fake-sync.ts` is an in-memory stand-in for the service that the unit and browser
  tests use; `test/sync-real.test.ts` checks the app against the real one.
- `e2e/`: the browser tests (Playwright, Firefox and Chrome) against a test build: start page, Build screen, play view,
  phones, dice, sync and the Lager (against `e2e/fake-service.ts`), offline use, the worker's lockdown.

## Sheet data

Sheet data from a PDF (Node runs the TypeScript directly):

```sh
node tools/extract-sheet.ts <blank Colorful A4.pdf>            # src/engine/data/colorful-a4.json
node tools/extract-character.ts <filled sheet.pdf> <out.json>  # a character as differences from it
node tools/update-mpmb.ts <upstream checkout>                  # MPMB's newer scripts into vendor/mpmb/
```

How to take a new upstream version: `vendor/README.md`, "Updating".
