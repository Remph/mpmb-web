# Develop

How to work on MPMB Web. What a pull request needs: [Contributing](../CONTRIBUTING.md). How it goes online:
[Deploy](deploy.md).

## Start

You need Node 26 and pnpm 10.

```sh
pnpm install
pnpm dev            # the app on localhost, reloads as you type
```

Sync is off in this build. To work on it, [run the service locally](../server/README.md#run-it-locally).

## Checks

| Command             | What it does                                                             |
| ------------------- | ------------------------------------------------------------------------ |
| `pnpm test`         | Unit tests (Vitest)                                                      |
| `pnpm check`        | Type checks; a Svelte warning fails it too                               |
| `pnpm build`        | The app, in `dist/`. `pnpm preview` serves it with the live headers      |
| `pnpm format:check` | Formatting (Prettier). `pnpm format` fixes it                            |
| `pnpm e2e`          | Browser tests in Firefox (Playwright). It builds first                   |
| `pnpm e2e:chrome`   | The same in Chrome                                                       |
| `pnpm e2e:both`     | Both browsers side by side, about 15 minutes on 4 processors             |
| `pnpm e2e:slow`     | Firefox on a slowed-down app, to find flaky tests ([below](#slow-mode))  |
| `pnpm test:db`      | The sync service on a real database ([setup](../server/README.md#tests)) |
| `pnpm dlx knip`     | Finds code nothing uses. Not needed for every change                     |

The browser tests need their browsers once:

```sh
pnpm exec playwright install firefox
pnpm exec playwright install --no-shell chromium
```

- **One file only:** `pnpm e2e e2e/dice.spec.ts`. Usually that is enough, because GitHub runs everything in both browsers
  on each pull request.
- **One command at a time:** they all use the same port.
- **A small or busy machine:** run `pnpm e2e` and `pnpm e2e:chrome` one after the other instead of `pnpm e2e:both`.

**The build fails when a script grows over 700 kB.** Then something big slipped in, or the app's own script needs a part
less: find what grew, and load a part that isn't needed at once on demand. The Lager's panel shows how
(`src/views/lager/LagerLine.svelte`).

### Slow mode

Some tests fail only on a slow machine, where a tap comes before the engine's answer or a load finishes after a change.
`pnpm e2e:slow` makes such races likely everywhere: storage opens up to 1.5 seconds late, each engine answer comes up to a
quarter of a second late, and every test runs three times. The delays differ in each run.

It isn't a check for every pull request. It runs now and then, and after a workflow failed following a deploy.

| Setting               | What it does                           | Without it |
| --------------------- | -------------------------------------- | ---------- |
| `E2E_REPEAT`          | How often each test runs               | 3          |
| `E2E_SLOW_STORAGE_MS` | The longest delay before storage opens | 1500       |
| `E2E_SLOW_ENGINE_MS`  | The longest delay of an engine answer  | 250        |
| `E2E_WORKERS`         | Browsers at once                       | 2          |

One test, ten times:

```sh
pnpm e2e:slow e2e/smoke.spec.ts -g "older sheet" --repeat-each 10
```

A test that fails in only some runs is flaky. Find the race first, then fix the app or what the test waits for: something
only the engine's answer or the opened storage shows, never a fixed time. A summary for scripts is in
`test-results/slow-mode.json`, the delays are in `e2e/slow-mode/`.

## How it fits together

MPMB's scripts were written for Acrobat. The app runs them unchanged on a stand-in for Acrobat's JavaScript API, inside a
Web Worker. The pages read the sheet's fields from there and write back to them, as a player would in the PDF.

```mermaid
flowchart LR
  views["Pages<br>src/views"] <--> rules["Rules for Build and Play<br>src/build, src/play"]
  rules <--> worker["Engine in a worker<br>src/worker, src/engine"]
  worker <--> mpmb["MPMB's scripts<br>vendor/mpmb"]
  views <--> store["Characters in the browser<br>src/store"]
  store <--> sync["Sync, optional<br>src/sync"]
  sync <--> service["Sync service<br>server"]
```

Rules are plain functions with their tests beside them. The `.svelte` files only show them.

## Where things are

**The sheet**

| Folder         | What is in it                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------- |
| `vendor/mpmb/` | MPMB's scripts, unchanged ([how to update them](../vendor/README.md))                          |
| `src/engine/`  | The stand-in for Acrobat: fields, events, calculations, dialogs. `data/` holds the blank sheet |
| `src/worker/`  | The engine in its worker, and the pop-ups that wait for an answer                              |
| `src/pdf/`     | Reads and fills MPMB's PDFs                                                                    |
| `src/popups/`  | MPMB's alerts, menus and dialogs on the page, and the app's own questions                      |

**The app**

| Folder                       | What is in it                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/views/`                 | The pages. `print/` is the app's own print layout                                                                                     |
| `src/session/`               | Everything the pages do with characters, behind one object (`src/session.svelte.ts`)                                                  |
| `src/store/`                 | Characters in the browser (IndexedDB), restore points and backup files                                                                |
| `src/build/`                 | What the Build screen reads and writes                                                                                                |
| `src/play/`                  | The same for the play view and for printing                                                                                           |
| `src/dice/`                  | The dice: fair random numbers, advantage                                                                                              |
| `src/guide/`                 | The guide for new players: its steps, and when one counts as done                                                                     |
| `src/start/`                 | The start page's line-up of characters                                                                                                |
| `src/homebrew/`              | House rules, one folder each, behind a switch ([how to add one](house-rules.md))                                                      |
| `src/offline/`               | The service worker: the app without network, and word of a new version                                                                |
| `src/app.css`, `src/look.ts` | The themes, whose colour tokens components use instead of colours of their own, and the looks they share (cards, buttons, text boxes) |
| `src/texts/`                 | Every visible text, in English and German (a house rule's own are in its folder)                                                      |

**The game master's area** (the DM view, at `#/dm`)

| Folder          | What is in it                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/dm/`       | Campaigns, sessions, encounters, monsters and the fight. It has databases of its own (`store.ts` and others) |
| `src/dm/data/`  | The SRD's monsters                                                                                           |
| `src/views/dm/` | Its pages                                                                                                    |

**Playing together**

| Folder                      | What is in it                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| `src/sync/`                 | The app's side of sync: the code, what to send and fetch, who has a character open         |
| `src/lager/`                | The group's shared item list                                                               |
| `src/offers/`, `src/turns/` | Hand-outs and "Your turn"                                                                  |
| `src/news/`                 | The one question an open page asks the service every few seconds                           |
| `server/`                   | The sync service ([its own page](../server/README.md)). The app's deploy doesn't upload it |

**Tests**

| Folder                   | What is in it                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `src/**/*.test.ts`       | Unit tests, beside the code they test                                                                             |
| `test/`                  | Tests across parts. The reference characters, saved in Acrobat, are compared field by field                       |
| `test/stored-campaigns/` | Campaigns as the app stored them, one per format ([what to do for a new one](../test/stored-campaigns/README.md)) |
| `e2e/`                   | The browser tests                                                                                                 |

A browser test that needs a character restores one with `e2e/restore.ts`, which also waits until its sheet is ready.
`test/fake-sync.ts` stands in for the service in most tests; `test/sync-real.test.ts` checks the app against the real one.
To see one reference character in a browser, open `test/browser/engine-check.html` under `pnpm dev`.

## Tools

| Command                                                         | What it makes                                                    |
| --------------------------------------------------------------- | ---------------------------------------------------------------- |
| `node tools/extract-sheet.ts <blank Colorful A4.pdf>`           | The blank sheet, `src/engine/data/colorful-a4.json`              |
| `node tools/extract-character.ts <filled sheet.pdf> <out.json>` | A character, as differences from the blank sheet                 |
| `node tools/update-mpmb.ts <upstream checkout>`                 | MPMB's newer scripts in `vendor/mpmb/`                           |
| `node tools/make-icons.ts`                                      | The app's icons, from `tools/app-icon.svg`                       |
| `node tools/make-picture-icons.ts <icons.json>`                 | The class, monster and item icons, each with its artist          |
| `node tools/make-dm-samples.ts`                                 | Samples of what the DM view stores, for `test/stored-campaigns/` |

How to take a new version of MPMB's sheet: [Updating](../vendor/README.md#updating).
