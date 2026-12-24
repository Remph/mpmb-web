# Contributing

Bug reports, ideas and pull requests are welcome. MPMB Web is a hobby project that was built for one play group first, so
an answer can take a few days.

## Report a bug

[Open an issue](https://github.com/Remph/mpmb-web/issues/new) with

- what you did, step by step,
- what you expected and what happened instead,
- your device and browser, and the version shown at the bottom of the start page.

Issues are public. Leave out characters and scripts with text from books other than the free rules (SRD 5.2.1), and
private details. **A security problem?** Don't describe it in an issue: open one that only asks for a private contact.

If MPMB's PDF does the same thing in Acrobat, the cause is in MPMB's scripts, which this app runs unchanged. Then report
it [to MPMB](https://github.com/morepurplemorebetter/2024_MPMBs-Character-Record-Sheet).

## Suggest a change

For anything bigger than a small fix, open an issue first. That is quicker than a finished pull request that doesn't fit,
above all for new buttons, pages or looks.

## Send a pull request

1. Fork the repository and start a branch from `main`.
2. Set it up: [Development](docs/development.md) has the commands and says where things are.
3. Make one change per pull request, with tests.
4. Run these before you push, and the browser tests your change can touch (`pnpm e2e <file>`):

   ```sh
   pnpm test
   pnpm check
   pnpm build
   pnpm format:check
   ```

5. Open the pull request and fill in the template. For a change people see, add screenshots, light and dark.

GitHub then runs everything in Firefox and Chrome. The first run of a new contributor waits until it is approved.

## House rules

- **MPMB's scripts stay unchanged.** Nothing in `vendor/mpmb/` is edited; the app adapts to them in `src/engine/`.
- **Only SRD 5.2.1 content.** No text or data from other Wizards of the Coast books, not in tests either.
- **No copies of the PDF's artwork or layout.** Pictures need a free licence, and are made by people.
- **The credits stay,** and so does the start page's note that the app is not affiliated with or endorsed by MPMB.
- **Every visible text comes in English and German** (`src/texts/`). If you don't speak German, say so in the pull request.
- **It has to work with a finger,** on phones and tablets too: buttons of at least 44 px, nothing that needs a mouse.
- **Colours come from the theme** (`src/app.css`), so every look and dark mode keep working.
- **Written with an AI?** That's fine, much of this app is. You are responsible for it: read it, test it and be able to
  explain it. [AGENTS.md](AGENTS.md) has the rules for coding agents.

By contributing, you agree that your work is published under the project's licence,
[GPL-3.0-or-later](LICENSE).
