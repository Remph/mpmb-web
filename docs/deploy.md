# Deploy

How this repository's own copy goes live at <https://remph.de/mpmb/>. To put up a copy of your own, read
[Host it yourself](self-hosting.md). A fork can use the same workflow with its own [setup](#set-it-up-once).

## What happens on a push to `main`

A merged pull request starts `.github/workflows/deploy.yml`:

1. **Checks.** Unit tests, database tests, type check and the build that goes online. Beside them, the browser tests in
   Firefox and Chrome, shared out over five machines each.
2. **Upload,** only if everything is green. `scripts/deploy.sh` copies `dist/` to the server over FTP with TLS.
3. **Look at the live page.** `tools/live-headers.ts` checks that it arrives with the headers from `public/.htaccess` and
   that one of the build's scripts is there.

A deploy never touches characters: they live in each player's browser. Changes to `.md` files alone don't deploy.

## Checks before the merge

Every pull request runs the same checks (`.github/workflows/pull-request.yml`), because GitHub's machines are slower than
most and a test can be red only there. Three things differ:

|                           | Pull request              | Deploy                                     |
| ------------------------- | ------------------------- | ------------------------------------------ |
| Machines for each browser | Three                     | Five                                       |
| New and changed tests     | Run up to five times more | Run once, like the others                  |
| A test that fails once    | Is red                    | Runs again; if it passes, it gets an issue |

A pull request with only `.md` files has no run. Run `pnpm format:check` yourself for those.

## When a run is red

> [!IMPORTANT]
> Use "Re-run failed jobs" only on the newest run. It uploads that run's own build, so an older run would put an older
> version online. It works for a day, as long as the build is kept; after that use "Re-run all jobs".

| What you see                                              | What happened                                 | What to do                                                           |
| --------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| A red browser test                                        | It failed twice; nothing was uploaded         | [Find the cause](#a-red-browser-test)                                |
| `upload-5` is red: "answered none of the machines"        | The FTP server didn't answer; nothing changed | [Re-run, or look at the server](#the-ftp-server-doesnt-answer)       |
| "Check the live headers" is red                           | The upload worked, the headers are wrong      | [Fix it soon](#the-live-headers-are-wrong)                           |
| A job is cancelled: "exceeded the maximum execution time" | It got stuck                                  | Re-run failed jobs. The app keeps working, even if an upload stopped |
| Only `report-flaky` is red                                | The upload worked, an issue may be missing    | Read the job's log                                                   |

### A red browser test

The run's page has the error files under "Artifacts" for 7 days, such as `browser-test-results-firefox-1`. They show what
the page looked like when the test failed. The other machines finish their tests too, so one run shows every failed test.

### A browser test that passes only on the repeat

The upload goes ahead, and the test gets an issue: "Flaky browser test: …". Such a test met a race, and that can be a real
bug that players meet too.

1. Find the race: hold back the one answer the test waits for.
2. Fix the app, or what the test waits for.
3. Close the issue with the fix.

[Slow mode](development.md#slow-mode) helps to find races.

### The FTP server doesn't answer

GitHub picks machines from several clouds, and the server may not answer all of them. A machine without an answer uploads
nothing and stays green with a warning, and the next job tries on another machine, up to `upload-5`. If that one is red,
"Re-run failed jobs" tries once more. If it keeps failing, the server is down or blocks GitHub's machines.

### The live headers are wrong

The new version is online, but add-on scripts may be unprotected or pop-ups may not work. Look at the host's Apache and
nginx settings for the domain first. Only the page needs the headers, not the scripts
and styles. To check by hand after `pnpm build`:

```sh
node tools/live-headers.ts https://example.org/mpmb/
```

This host drops the headers from files of 1,024 bytes or more. So `index.html` has to stay below that: the build takes its
comments out, and `scripts/deploy.sh` stops above 1,000 bytes. If it does, move something from the page into a script or
stylesheet.

## Set it up once

**The server** needs Apache with `mod_headers`, and an FTP user whose base folder is the app's own folder, so it can't
reach the rest of the site.

**On GitHub,**

1. Under Settings, Environments, make an environment `remph.de` and set "Deployment branches" to `main` only.
2. Add its secrets:

   | Secret            | What to put there                             |
   | ----------------- | --------------------------------------------- |
   | `DEPLOY_HOST`     | The server's name in its TLS certificate      |
   | `DEPLOY_USER`     | The FTP user                                  |
   | `DEPLOY_PASSWORD` | Its password                                  |
   | `DEPLOY_DIR`      | The app's folder as that user sees it, so `/` |

3. Under Actions, "Deploy to remph.de", start the workflow with "dry run" ticked. Read the list of uploads and deletions
   before the first real one.
4. In a public repository: under Settings, Actions, General, let workflows of pull requests from forks wait for approval
   for **all** external contributors. Before you approve a run, look at what it changes in `.github/`, `package.json` and
   `tools/`. It gets no secrets, but it uses the machines a deploy needs.

**In a fork,** put your own addresses in place of `https://remph.de/mpmb/`, `https://www.remph.de/mpmb/` and
`https://sync.remph.de`. The tests expect them too, so replace them together in `public/.htaccess`, `.github/workflows/`,
`vite.config.ts`, `playwright.config.ts`, `test/` and `e2e/`. The other build settings are in `checks.yml`
(`VITE_PRIVACY_URL`, `VITE_DEFAULT_THEME`).

## Safety nets

- **The login stays apart.** Only the upload jobs get the FTP secrets, and they run no code from the dependencies.
- **No half builds.** Without `index.html`, `.htaccess` and `assets/`, nothing is uploaded.
- **No wrong folder.** The upload stops if the folder holds subfolders the app doesn't make.
- **The app works during an upload.** New files go up before `index.html`, old ones are deleted last.
- **Open tabs keep working.** The previous build's files stay for one more deploy. `deploy-files.txt` on the server lists
  the build that is up; without that list, a deploy deletes nothing.
- **Nothing hangs for hours.** Every job has a time limit.

## Upload by hand

1. `pnpm build`, with the settings from `checks.yml`.
2. Copy everything in `dist/` into the folder, including the hidden `.htaccess`.
3. Delete `deploy-files.txt` on the server, because it no longer names the build that is up.

## If one machine takes much longer

Playwright shares out whole files by their number of tests, not by their time. Look for one slow file first. More machines
don't always help: with the files of December 2026, five are faster than four and than six. The number is `shard` in
`checks.yml`.
