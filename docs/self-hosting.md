# Host it yourself

MPMB Web is a static site: build it, copy the files to a web server, done. Characters stay in each player's browser, so
your server stores nothing.

|              | Just the app                                      | With sync                                                                       |
| ------------ | ------------------------------------------------- | ------------------------------------------------------------------------------- |
| **You get**  | The whole sheet, separately in each browser       | Characters on every device, the group's shared Lager, hand-outs and "Your turn" |
| **You need** | A web server with HTTPS that lets you set headers | The same, plus Node 22 or newer, MySQL or MariaDB, and a (sub)domain of its own |
| **Guide**    | This page                                         | This page, then [Sync service](sync-service.md)                                 |

You can start with the app and add sync later.

## 1. Get the code

You need Node 26 and pnpm 10.

```sh
git clone https://github.com/Remph/mpmb-web.git
cd mpmb-web
pnpm install
pnpm dev            # a first look, on your own computer
```

## 2. Set the headers

The page has to arrive with three headers:

- **`Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`** let MPMB's scripts wait for your answer to a pop-up.
  Without them, every question is answered "Cancel".
- **`Content-Security-Policy`** keeps add-on scripts from loading code or sending a character elsewhere. It names your
  app's address.

### Apache

The build brings a `.htaccess` that sets all three, plus caching and compression (it needs `mod_headers`). In
`public/.htaccess`, change two addresses in the `Content-Security-Policy` line:

| Replace                                             | With                                                         |
| --------------------------------------------------- | ------------------------------------------------------------ |
| `https://remph.de/mpmb/ https://www.remph.de/mpmb/` | Your app's address, such as `https://example.org/mpmb/`      |
| `https://sync.remph.de`                             | Your sync service's address, or nothing if you don't run one |

### nginx

nginx doesn't read `.htaccess`. Put this into your configuration, with your app's folder and its address after
`script-src`. If you run the sync service, add its address after `connect-src 'self'`.

```nginx
# In the http block: files with a hash in their name never change, the others are checked on every visit.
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

  # The biggest script is 5 MB, compressed about 1.2 MB.
  gzip on;
  gzip_types text/css text/javascript application/javascript application/json image/svg+xml;

  # Many mime.types files don't know the web app manifest yet.
  location ~ \.webmanifest$ { default_type application/manifest+json; }
}
```

> [!NOTE]
> Keep `'unsafe-eval' blob:` in the policy: MPMB's scripts run through `eval`, as in Acrobat. The app cuts them off from
> the network.

## 3. Build

```sh
pnpm build          # the app, in dist/
```

These settings are optional. Write them in front of the command or into a `.env.local` file next to `package.json`:

| Setting               | What it does                                                                 | Without it        |
| --------------------- | ---------------------------------------------------------------------------- | ----------------- |
| `VITE_SYNC_URL`       | Your sync service's address, such as `https://sync.example.org`              | No sync, no Lager |
| `VITE_PRIVACY_URL`    | Links your privacy policy on the start page and in the About window          | No link           |
| `VITE_PRIVACY_URL_DE` | The same for the German pages                                                | The link above    |
| `VITE_DEFAULT_THEME`  | The look for visitors who haven't picked one: `purple`, `campfire` or `oled` | `purple`          |

For example:

```sh
VITE_PRIVACY_URL=https://example.org/privacy VITE_DEFAULT_THEME=campfire pnpm build
```

## 4. Upload

Copy everything in `dist/` to your server, including the hidden `.htaccess`. Any folder works, the domain's root too.

## 5. Check

Open the app over HTTPS, then the browser's developer tools (F12), "Console":

- [ ] `self.crossOriginIsolated` answers `true`.
- [ ] There are no "Content Security Policy" errors.

| If you see                                           | Then                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| An empty page                                        | The address after `script-src` isn't the one you opened                |
| "This browser doesn't let the page wait for answers" | The two `Cross-Origin` headers are missing, or the page isn't on HTTPS |
| Errors about `connect-src`                           | The sync service's address is missing after `connect-src`              |

## Updates

```sh
git pull
pnpm install
pnpm build
```

Upload `dist/` again, `assets/` first and `sw.js` last. Leave the old files in `assets/` for a while: a tab that is still
open needs them until its next reload.

## Rules for a public copy

- **Publish your source** if you change the app. It is GPL-3.0-or-later.
- **Keep the credits and the note on the start page** that MPMB Web is not affiliated with or endorsed by
  MorePurpleMoreBetter, with its links to MPMB's sheets. MPMB asked for both.
- **Add no other Wizards of the Coast content.** Only SRD 5.2.1 content is included; players load their own add-on scripts.
