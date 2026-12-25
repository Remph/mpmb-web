# AGENTS.md

Rules for coding agents working on MPMB Web, a browser version of MPMB's D&D 5.5e (2024) character sheet. Static site:
Vite, Svelte 5, TypeScript (strict), pnpm. Public repository, GPL-3.0-or-later.

## Commands

```sh
pnpm install
pnpm test                     # unit tests; one file: pnpm test src/dice/dice.test.ts
pnpm check                    # types; a Svelte warning fails it too
pnpm build
pnpm format                   # Prettier
pnpm e2e e2e/dice.spec.ts     # one browser test in Firefox; e2e:chrome for Chrome
pnpm test:db                  # only for server/, src/sync/, src/lager/; needs MariaDB (server/README.md)
```

Before you call a change done, `pnpm test`, `pnpm check`, `pnpm build` and `pnpm format:check` pass, and the browser tests
it can touch. The whole browser suite takes many minutes: run single files. Never skip a test or make it wait longer to
get it green; find out why it fails.

## Where things are

| Folder                    | What is in it                                                        |
| ------------------------- | -------------------------------------------------------------------- |
| `vendor/`                 | MPMB's scripts. **Never edit them**                                  |
| `src/engine/`             | The stand-in for Acrobat that runs them, in a worker (`src/worker/`) |
| `src/build/`, `src/play/` | Rules as plain functions, tests beside them                          |
| `src/views/`              | Svelte components, which only show things                            |
| `src/dm/`                 | The game master's area                                               |
| `src/sync/`, `server/`    | Sync, and the service behind it                                      |
| `src/homebrew/`           | House rules, one folder each (`docs/house-rules.md`)                 |
| `src/texts/`              | Every visible text, `en.ts` and `de.ts`                              |
| `src/app.css`             | Colour tokens and the shared look of buttons and tabs                |
| `e2e/`                    | Browser tests                                                        |

More: `docs/development.md`.

## Rules

- **Content:** only SRD 5.2.1 material. Never add names, text or data from other D&D books, not in tests either.
- **Keep** the credits, and the start page's note and links about MPMB (`src/mpmb-links.ts`).
- **Upstream quirks** are handled in `src/engine/`, never in `vendor/`.
- **Tests** come with the code. What Acrobat does decides how the engine behaves.
- **Texts:** add every visible text to `en.ts` and `de.ts`. A missing key is a type error. A house rule's texts are in its
  own folder (`docs/house-rules.md`).
- **Look:** use the tokens and shared classes of `src/app.css`. No colours of your own in a component, no
  `prefers-color-scheme`, no new kind of button or tab.
- **Touch first:** targets of at least 44 px, nothing that only works on hover, inputs with at least 16 px text. No sideways
  scrolling from phone width to 2560 px.
- **Stored data:** people's characters and campaigns must still open. Never edit the samples in `test/stored-campaigns/`;
  add new ones (see its README).
- **Comments** say why the code is as it is. No dates of decisions, names, or pull request numbers.
- **File names** must differ in more than upper and lower case (Windows).
- **Dependencies:** as few as possible, well maintained, with a licence that fits the GPL. Say so in the pull request.

## Git

- Work on a branch (`feature/<what-changes>`), never on `main`: a merge to `main` goes online.
- No force-push, no rebase of a pushed branch. Merge `main` in instead.
- One change per pull request, with the template filled in and the checks you really ran.
- Never commit secrets, private characters or players' names.
