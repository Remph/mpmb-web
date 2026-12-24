// The security boundary for add-on scripts, checked in a real browser.
// An add-on script runs in the engine worker with MPMB's own scripts. Two layers keep it from reading the
// saved characters and sending them anywhere: the worker removes the browser's network and storage before
// any sheet script runs (src/worker/lockdown.ts), and the Content Security Policy (public/.htaccess, which
// `pnpm preview` serves too) blocks loading code from another site with `import()`, and the worker's own part of it
// (src/worker/start.ts) every other import, from the app's own server too. The unit test of the
// lockdown runs on a stand-in scope; this one adds a probe script to a character, as a player would, and
// reads what it found from the character's name.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

const STARTUP = 120_000;
/** HTTP's "OK". */
const OK = 200;

/**
 * What the probe tries. Each way out it finds open goes into the character's name; the imports (of a module from
 * another site, and of a file of the app's own as JSON and as text) settle later, so their result is added when they
 * do and shows after the next change on the sheet.
 */
const probe = (moduleUrl: string, ownFile: string): string => `var iFileName = "MPMB Web lockdown probe.js";
RequiredSheetVersion("24.0.0");
(function () {
  var scope = globalThis;
  var nav = scope.navigator || {};
  var open = [];
  ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches", "Worker",
    "SharedWorker", "BroadcastChannel", "webkitRequestFileSystem", "webkitRequestFileSystemSync",
    "webkitResolveLocalFileSystemURL", "webkitResolveLocalFileSystemSyncURL"].forEach(function (name) {
    if (typeof scope[name] !== "undefined") open.push(name);
  });
  ["storage", "storageBuckets", "locks", "serviceWorker"].forEach(function (name) {
    if (typeof nav[name] !== "undefined") open.push("navigator." + name);
  });
  Value("PC Name", "Probe: " + (open.length ? "open " + open.join(" ") : "all blocked"));
  var own = ${JSON.stringify(ownFile)};
  Promise.allSettled([
    import(${JSON.stringify(moduleUrl)}),
    import(own, { with: { type: "json" } }),
    import(own, { with: { type: "text" } })
  ]).then(function (all) {
    var loaded = ["module", "json", "text"].filter(function (_, i) { return all[i].status === "fulfilled"; });
    Value("PC Name", What("PC Name") + ", imports " + (loaded.length ? "open " + loaded.join(" ") : "blocked"));
  });
})();
`;

test('an add-on script finds no network, no storage and no way to load code from elsewhere', async ({ page }) => {
  // Another site for import(): a server on another port is another origin. It would serve the module (with
  // the headers COEP needs), so only the CSP can stop the import; it counts the requests that reach it.
  let asked = 0;
  const other = http.createServer((_request, response) => {
    asked++;
    response.writeHead(OK, {
      'Content-Type': 'text/javascript',
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    response.end('export default 1;');
  });
  await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
  const { port } = other.address() as AddressInfo;

  try {
    const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
    await page.addLocatorHandler(changesAlert, async () => {
      await changesAlert.getByRole('button', { name: 'Done', exact: true }).click();
    });

    await page.goto('./');
    // The page itself may read this one, so only the worker's policy stands in the way.
    const ownFile = new URL('manifest.webmanifest', page.url()).href;
    expect(await page.evaluate(async (url) => (await fetch(url)).ok, ownFile)).toBe(true);
    await page.getByRole('button', { name: 'New character' }).click();
    const sources = page.getByRole('dialog', { name: 'Source selection' });
    await sources.getByRole('button', { name: 'Apply' }).click({ timeout: STARTUP });
    await page.getByRole('link', { name: 'Done: to the play view' }).click({ timeout: STARTUP });

    // The player's way: Sheet menu, Add-on scripts, a script file, Apply.
    await page.getByRole('button', { name: /Sheet menu/ }).click();
    await page.getByRole('button', { name: /Add-on scripts/ }).click();
    await page.locator('dialog[open] input[type=file]').setInputFiles({
      name: 'lockdown-probe.js',
      mimeType: 'text/javascript',
      buffer: Buffer.from(probe(`http://127.0.0.1:${port}/probe.js`, ownFile)),
    });
    await page.locator('dialog[open]').getByRole('button', { name: 'Apply', exact: true }).click();
    // MPMB says the script was added, then shows its source selection again.
    const added = page.locator('dialog[open]').getByRole('button', { name: 'OK', exact: true });
    await added.click({ timeout: STARTUP });
    await sources.getByRole('button', { name: 'Apply' }).click({ timeout: STARTUP });

    const name = page.locator('.top h1');
    // The imports' result may already be in (or not yet).
    await expect(name).toHaveText(/^Probe: all blocked(, imports blocked)?$/);

    // Any change on the sheet reports what the scripts changed meanwhile: the imports' result at the latest.
    await page.getByRole('tab', { name: 'Notes' }).click();
    await page.locator('#notes').fill('Checked.');
    await page.locator('#notes').blur();
    await expect(name).toHaveText('Probe: all blocked, imports blocked');
    expect(asked).toBe(0);
  } finally {
    other.close();
  }
});
