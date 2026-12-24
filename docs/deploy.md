# Deploy

How this repository's own copy goes live, at <https://remph.de/mpmb/>. To run a copy of your own, see
[self-hosting.md](self-hosting.md); a fork can reuse the workflow below with its own environment and secrets, and its own address in
the last step's `tools/live-headers.ts` call.

Every push to `main` (a merged pull request) runs
`.github/workflows/deploy.yml`. It starts with the checks in `.github/workflows/checks.yml`, side by side:

- `build`: unit tests, database tests (a MariaDB container), type check, and the build that goes online.
- `browser-tests`, ten of them: the browser tests in Firefox and in Chrome, for each browser shared out over five
  machines, one test at a time on each.

The same checks run on every pull request before its merge (`.github/workflows/pull-request.yml`), because GitHub's
machines are slower than most and set up differently: a test can be green everywhere else and red there. Three things
differ. The browser tests are shared out over three machines each, so that a deploy and a pull request fit into the 20
jobs GitHub runs at once on the free plan. The new and changed ones run up to five times more (`changed-tests`,
`tools/changed-tests.ts`). And nothing is repeated: a test that fails now and then is red. Pull requests with only `.md`
files have no run, so run `pnpm format:check` by hand for those.

Only when all of them are green, `upload` starts: `scripts/deploy.sh` uploads `dist/` into that folder over FTP with
TLS. It is the only kind of job with the FTP login: it gets just the built `dist/` and runs no dependency code. The
folder then holds this build and the previous one; characters are not on the server (they live in each player's
browser), so a deploy never touches them.

- Last, the deploy checks that the live page (as `/mpmb/` and as `index.html`, the copy the service worker keeps for
  offline use) arrives with the Content Security Policy and the isolation headers exactly as `public/.htaccess` sets
  them, and that one of the build's scripts is there (`tools/live-headers.ts`; by hand after `pnpm build`:
  `node tools/live-headers.ts [https://example.org/mpmb/]`). Red there means the upload went through but the server doesn't apply `.htaccess` to
  the page as before: the app may be unprotected (no CSP) or broken (no isolation, no pop-ups). Look at the host's Apache
  and nginx settings for the domain first. (The scripts and styles come without these headers, which is fine: only the
  page's count.)
- The host sends files of 1,024 bytes or more without the headers from `.htaccess`, so `index.html` has to stay smaller.
  The build leaves its comments out (`tools/small-page-plugin.ts`), and `scripts/deploy.sh` stops before the upload when
  it is over 1,000 bytes. The fix then is to move something out of it into a script or stylesheet of its own.
- The upload job first asks whether the FTP server answers its machine (`scripts/ftp-answers.sh`). GitHub picks the
  machines from several clouds, and the server may not answer all of them. Without an answer the job uploads
  nothing, stays green with a warning, and the next one (`upload-2` to `upload-5`) starts on another machine; the jobs
  after the one that uploads are skipped. When `upload-5` is red with "answered none of the machines", nothing on the
  server has changed: "Re-run failed jobs" tries one more machine, and if that keeps failing, the server is down or
  blocks GitHub's machines (each job's "Set up job" names its cloud). Only do that on the newest run: a rerun uploads
  that run's own build, so an older one would put an older version online.
- A browser test that fails twice stops the run before the upload; the other parts still finish, so one run shows every
  failed test. The error files (what the page showed when each test failed) are on the run's page on GitHub, under
  Artifacts, as `browser-test-results-firefox-1` to `-chrome-5` (the browser and the number of the part), for 7 days.
  "Re-run failed jobs" repeats only the red part and then uploads, on the newest run only, as above, and within a day: the
  build is kept that long. Later, use "Re-run all jobs", which builds again.
- A browser test that passes only on the repeat doesn't stop the upload. The job `report-flaky` makes an issue for it
  ("Flaky browser test: ...", `tools/flaky-tests.ts`), or adds a comment when that issue is still open. Such a test meets
  a race, and that can be a real bug of the app that players meet too (a mark set right before a reload was once lost that
  way). So find the race first: a probe that holds back the one answer the test waits for. Then fix the app or the
  test's wait, and close the issue with the fix. When only `report-flaky` is red, the upload went through.
- Every job has a time limit (`timeout-minutes`), because a stuck one would hold up every later deploy for up to 6 hours.
  A job that runs out of time shows as cancelled, not as red ("has exceeded the maximum execution time" in the run's
  annotations), and nothing after it starts: use "Re-run failed jobs", which repeats cancelled ones too, on the newest
  run only, as above. The upload's own limit is many times what it needs, so that it never cuts a slow upload off
  halfway. Should that happen all the same, the app keeps working, and the next deploy finishes the job.
- Playwright shares out whole test files, by their number of tests, not by how long they take. When one part takes much
  longer than the others, look for one slow file. For another part in each browser, add the number to `shard`
  in `checks.yml`. Try the new number first: where the cuts fall decides, so one part more can be slower (with the files of
  December 2026, five parts are faster than four and than six).
- The folder needs Apache with `mod_headers`: `public/.htaccess` sends the two cross-origin isolation
  headers the pop-ups depend on, keeps `index.html` fresh and caches the hashed build files.
- Setup, once: an FTP user whose base folder is the app's folder (so it can't reach the rest of the
  site). Then in Settings, Environments, a new environment `remph.de` with "Deployment branches"
  set to `main` only, and in it the secrets `DEPLOY_HOST` (the server name in its TLS certificate),
  `DEPLOY_USER`, `DEPLOY_PASSWORD` and `DEPLOY_DIR` (`/` for such a user). Then Actions, "Deploy to
  remph.de", Run workflow with "dry run" ticked, and read the list of uploads and deletions.
- Setup, once, in a public repository: in Settings, Actions, General, let the workflows of pull requests from forks wait
  for approval for all external contributors, not only first-time ones. A pull request from a fork runs its own version of
  the workflows. It gets no secrets and a token that can only read, but it uses the machines a deploy needs. Before
  approving a run, look at what the pull request changes in `.github/`, `package.json` and `tools/`.
- Safety nets: no upload without `index.html`, `.htaccess` and `assets/` in the build, and none into
  a folder that has subfolders the app doesn't make (a wrong `DEPLOY_DIR` pointing at the site's root).
  The new build files go up before `index.html`, and the old ones are removed last, so the app keeps
  working during an upload.
- A tab left open from before keeps working too, also while it is in use: the previous build's files stay for one
  more deploy (`deploy-files.txt` on the server lists the build that is up; each deploy spares those files and
  deletes older ones). Without that list (the first deploy after an upload by hand) a deploy deletes nothing.
  The tab gets the new version at its next reload.
- By hand: `pnpm build`, then copy everything in `dist/` into the folder, including the hidden
  `.htaccess`, and delete `deploy-files.txt` (it no longer names the build that is up). Old build files may stay;
  the next deploy from Actions keeps them once more, then removes them.
