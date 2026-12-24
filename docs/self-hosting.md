# Host it yourself

MPMB Web is a static site: build it once, copy the files to any web server that can send a few headers. Characters
live in each player's browser, so the server keeps no data. The sync service (characters on every device, the
group's Lager) is optional and runs apart from the app.

## 1. Build

Needs Node 26 and pnpm 10.

```sh
git clone https://github.com/Remph/mpmb-web.git
cd mpmb-web
pnpm install
pnpm build          # the app, in dist/
```

`pnpm preview` serves `dist/` on localhost with the right headers, for a first look.

The start page and the About window link to your privacy policy if you name it when you build:
`VITE_PRIVACY_URL=https://example.org/privacy pnpm build`, plus `VITE_PRIVACY_URL_DE=…` if you have a German version
(German pages then link to that one). Without `VITE_PRIVACY_URL` there is no privacy link.

The app starts in its own Purple theme. To give your visitors another one, name it when you build:
`VITE_DEFAULT_THEME=campfire pnpm build` (one of `purple`, `campfire`, `oled`). It shows to everyone who hasn't
picked a theme in the Look window yet; a theme someone picked there stays theirs. A name the app doesn't know stops
the build. Like the other settings, it can also go in a `.env` file next to `package.json`.

## 2. Upload

Copy everything in `dist/` to your server, including the hidden `.htaccess`. Any folder works (the build uses
relative paths): the domain's root or a subfolder like `/mpmb/`. Serve it over HTTPS: the browser needs a secure
page for the offline copy and for shared memory (below).

## 3. Headers (required)

The engine runs MPMB's scripts in a worker that waits for the sheet's pop-ups with shared memory. Browsers allow that
only on a cross-origin isolated page, so the page must come with these two headers, or the app won't start:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Then the Content Security Policy. It keeps add-on scripts from loading code or sending a character elsewhere. Take
the one in `public/.htaccess` and change two things for your server:

- `script-src`: replace `https://remph.de/mpmb/ https://www.remph.de/mpmb/` with your app's address, such as
  `https://example.org/mpmb/` (or `'self'` if the app is the only thing on its domain). Keep `'unsafe-eval' blob:`:
  MPMB's scripts run through `eval`, as in Acrobat, and the worker starts from a `blob:` URL. The app itself takes
  every connection away from that worker, so `connect-src` is about the page only.
- `connect-src`: replace `https://sync.remph.de` with your own sync service, or remove it if you run none.

**Apache** (with `mod_headers`): `dist/.htaccess` does all of this, plus caching and compression. Edit those two
parts of its Content-Security-Policy line, best in `public/.htaccess` before the build.

**nginx**: there is no `.htaccess`, so set the headers in the server block, for example:

```nginx
# In the http block: the page, service worker, manifest and look.js have no hash in their name, so browsers
# check them on every visit; the hashed build files may stay cached. (An empty value sends no header.)
map $uri $mpmb_cache {
  "~(/|\.html|\.webmanifest|/sw\.js|/look\.js)$"  "no-cache";
  "~-[A-Za-z0-9_-]{8}\.(js|css|woff2?)$"          "public, max-age=31536000, immutable";
  default                                         "";
}

# In the server block:
location /mpmb/ {
  add_header Cross-Origin-Opener-Policy "same-origin" always;
  add_header Cross-Origin-Embedder-Policy "require-corp" always;
  add_header Content-Security-Policy "default-src 'self'; script-src https://example.org/mpmb/ 'unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'self'" always;
  add_header Cache-Control $mpmb_cache always;
  # Many mime.types files don't know the web app manifest yet.
  location ~ \.webmanifest$ { default_type application/manifest+json; }
}
```

**Check it:** open the app, then the browser's developer tools. `self.crossOriginIsolated` in the console must be
`true`, and the console must show no "Content Security Policy" errors. The page itself (and `index.html`, which the
service worker keeps for offline use) needs the headers; the build's `.js` and `.css` files may come without them.

## 4. Sync service (optional)

Without it, everything works on one device per browser; players move characters with backup files. With it, the
players' characters follow them to every device and the group shares a Lager. A build without `VITE_SYNC_URL`
(step 1 below) has no sync: the start page says sync isn't set up, and the Lager stays closed.

It needs Node 22 or newer and MySQL or MariaDB, on its own (sub)domain with HTTPS:

1. Point the app at it when you build: `VITE_SYNC_URL=https://sync.example.org pnpm build`, and put that address
   into the policy's `connect-src` (section 3).
2. Build the service: `pnpm build:server`. Upload `server/start.cjs`, `server/package.json` and
   `server/dist/app.cjs` (no `npm install` needed: the bundle holds its libraries).
3. Set these environment variables and start `node start.cjs` (or let your host's Node.js manager start it):
   - `DB_HOST`, `DB_PORT` (default 3306), `DB_NAME`, `DB_USER`, `DB_PASSWORD`: an empty database; the service builds
     its tables itself.
   - `ADMIN_PASSWORD`: a long password for `/admin`, where you keep groups, campaigns and players and make invite
     links. A player opens their link once, and the app makes their code on their own device: you never see it.
   - `APP_URL`: your app's address, such as `https://example.org/mpmb/`. Invite links start with it.
   - `ALLOWED_ORIGINS`: your app's origin, such as `https://example.org` (comma-separated for several). No origin
     is built in: without it, browsers can't read any of the service's answers, so the app can't sync.
   - `PORT`: default 3000.
4. Put it behind a reverse proxy with HTTPS that adds the caller's real address as the last entry of
   `X-Forwarded-For` (nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`). The limit on wrong
   codes counts per address. If browsers reach the service directly, with no proxy in front, set `BEHIND_PROXY=0`
   instead: it then goes by each connection's own address.
5. Open `https://sync.example.org/health`: `database` should say `connected`. Then `/admin`.

More on the service (settings, routes, a database on another server, backups, tests):
[server/README.md](../server/README.md).

## Updates

Pull, `pnpm install`, `pnpm build`, upload `dist/` again. Keep the previous build's files for a while (or upload the
new files before `index.html`), so a tab left open keeps working until its next reload.

## Licence and credits

MPMB Web is GPL-3.0-or-later: if you change it and put it online, publish your source too. Keep the credits, and keep
the start page's note that MPMB Web is not affiliated with or endorsed by MorePurpleMoreBetter, with its links to
MPMB's sheets (MPMB asked for both). Only SRD 5.2.1 content is included; don't add other Wizards of the Coast content
to a public copy.
