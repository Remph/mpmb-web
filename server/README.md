# MPMB Web sync service

The optional service behind sync: a player's characters follow them to every device, with one code per player, and
the group shares one storage list, the Lager. It is a small Node program with a MySQL or MariaDB database, on its own
(sub)domain with HTTPS, apart from the app. The app's deploy never uploads this folder. The short setup is in
[docs/self-hosting.md](../docs/self-hosting.md), step 4; this file has the details.

The app's side lives in `src/sync/` (the code window and the start page line in `src/views/sync/`): it keeps
IndexedDB as the copy it works on and sends changes here at most every 5 seconds.

## What it does

- **Codes.** Whoever runs the service adds a player on the admin page and sends them an invite link, which makes a
  four-word code ("orbit-hazard-melt-ripple") on the player's device. When a link won't open, the admin makes the
  code there and passes it on. A player can be removed there again.
  The database keeps only a slow hash of it (scrypt). A device types the code once and gets a token back; the
  token is what every later request carries. After 10 wrong codes from one address (for IPv6: one /64 network), it
  waits a quarter of an hour. Higher limits count a wider IPv6 network (/48) and everyone together.
- **Characters.** The app saves a character as two parts the service never reads: `meta` (what the character list
  shows) and `data` (the sheet). Every save names the version it started from; a save from an older copy gets
  `409` and the app keeps that copy as a restore point instead of losing it. A deleted character stays as a mark,
  so the other devices learn of it.
- **"Open on another device".** A device that has a character open holds a lease on it and renews it (every 45 s or
  so); a lease lapses 2 minutes after its last renewal, for example when a laptop goes to sleep. Another device gets
  `423` with who holds it and since when, and can read the character or take it over. The first device learns
  this at its next renewal.
- **The Lager**: the group's storage, one list for everyone with a code: groups of items (each either with a
  place per item, like magic items, or with counts, like materials) and the group's gold (kept in copper, so
  1,234.5 gp is exact). Changes come as small steps (`ops`): `addGroup`, `renameGroup`, `removeGroup`, `add`,
  `count` (by a difference), `set` (name, place, note, group), `remove`, `gold` (`by` or `to`, in copper),
  `goldNote`. Counts and gold move by differences, so two players' "+1" at the same moment both count; for a
  name, place or note the last change wins. A request counts whole or not at all. With `request` (an id the app
  makes once per request and sends again with a retry) the service applies it once, however often it arrives (it
  remembers the ids for 30 days). Every change moves the Lager's `version` on; with `?since=`
  an unchanged Lager answers with its version only.
- **One question every few seconds.** An open page asks `GET /news` every 5 seconds: the player's hand-outs, their
  "Your turn" and, while the Lager is open, its version (`null` when the player isn't in that campaign). Only when
  that version is a new one does the page read the Lager itself. `GET /offers` and `GET /turns` stay for pages opened
  before the app was updated.
- **Hand-outs.** The game master offers an item to the campaign or gives it to one player. A campaign has at most 20
  that wait for answers and 100 won in the last 30 days that nobody has put into a character yet. When a winner leaves
  the campaign before that, the item goes back to the game master. Ended hand-outs are deleted after 30 days.

| Route                           | Body                       | Answer                                                                                                                        |
| ------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                   |                            | `runner`, `uptime`, `commit`, `built`, `database`: no login needed                                                            |
| `POST /login`                   | `{code, device}`           | `{token, player, device}`; `401` wrong code, `429` waiting                                                                    |
| `POST /join`                    | `{invite, device}`         | `{code, token, player, device, campaigns}`; `401` bad invite                                                                  |
| `GET /campaigns`                |                            | `{campaigns: [{id, name, group, gm, leads, players, characters?}]}`; `characters` (`{name, player}`) only for its game master |
| `GET /devices`                  |                            | `{player, devices: [{id, name, lastSeen, current}]}`                                                                          |
| `DELETE /devices/:id`           |                            | `204`: that device is signed out ("Forget this device")                                                                       |
| `GET /characters`               |                            | `{characters: [{id, version, deleted, meta, lease, …}]}`                                                                      |
| `GET /characters/:id`           |                            | the same, plus `data`                                                                                                         |
| `PUT /characters/:id`           | `{version, meta, data}`    | `{version, updated}`; `409` newer version, `423` held                                                                         |
| `DELETE /characters/:id`        | `{version}`                | `{version, updated}`                                                                                                          |
| `POST /characters/:id/lease`    | `{takeOver?}`              | `{since, until}`; `423` with `lease` when held elsewhere                                                                      |
| `DELETE /characters/:id/lease`  |                            | `204`                                                                                                                         |
| `GET /lager?campaign=c&since=n` |                            | campaign c's Lager; only `{version}` while it is still at n                                                                   |
| `POST /lager`                   | `{campaign, ops, request}` | the Lager after the ops; `400` with the bad op's `index`                                                                      |
| `GET /news?lager=c`             |                            | `{offers, turns, lager}`: the two below, and the Lager's version                                                              |
| `GET /offers`                   |                            | `{offers}`: running hand-outs, and those ended in the last hour                                                               |
| `POST /offers`                  | `{campaign, name, …, to?}` | the offer; GM only (`403`); `to`: one player; `request`: made once                                                            |
| `POST /offers/:id/answer`       | `{want}`                   | the offer; `409` once it isn't open                                                                                           |
| `POST /offers/:id/roll`         |                            | the offer with this player's d20, rolled here; once per round                                                                 |
| `POST /offers/:id/decide`       | `{winner}` or `{roll}` …   | a winner, a roll-off, `{lager}` or `{cancel}` (once won too); GM                                                              |
| `POST /offers/:id/taken`        | `{place, name?}`           | the offer, taken; the Lager lists it with that character, once                                                                |
| `GET /turns`                    |                            | `{turns}`: where this player has the turn or is next (2 h at most)                                                            |
| `PUT /turns/:campaign`          | `{round, now, nowName, …}` | `{}`; GM only (`403`); `now`/`next`: the campaign's players or null                                                           |
| `DELETE /turns/:campaign`       |                            | `{}`; GM only: the fight ended, the players' bars go                                                                          |
| `GET`, `POST /admin`            | the form                   | the admin page                                                                                                                |
| `GET /admin/fonts/:name.woff2`  |                            | the admin page's letters (bundled)                                                                                            |

All but `/health`, `/login`, `/join` and `/admin` need `Authorization: Bearer <token>`. Errors are `{error: "…"}`. Paths may
also start with `/api`.

## Settings

Environment variables the service reads:

| Variable                            | What                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| `DB_HOST`, `DB_PORT` (3306)         | the database server                                                                   |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | an empty database and its user; the service builds its tables itself                  |
| `ADMIN_PASSWORD`                    | a long password for `/admin` (a password manager can make one)                        |
| `APP_URL`                           | the app's address, like `https://example.org/mpmb/`: invite links start with it       |
| `ALLOWED_ORIGINS`                   | the app's origin, like `https://example.org` (comma-separated for several; see below) |
| `PORT` (3000)                       | where it listens (a Node.js manager like Passenger sets it itself)                    |
| `BEHIND_PROXY`                      | `0` when no web server stands in front of the service (see "Run it", step 6)          |
| `DB_DEBUG`                          | `1` adds MySQL's own message and the settings to `/health`, for setting up only       |

## Run it

1. **Build:** `pnpm build:server` bundles the service with its two libraries into `dist/app.cjs`. No `npm install`
   on the server.
2. **Upload** `start.cjs`, `package.json` and `dist/app.cjs` into the application's folder.
3. **Settings:** set the variables above (on a host with a Node.js manager, such as Plesk's, on its environment
   page), then start `node start.cjs` or restart the app there.
4. **Check** `https://sync.example.org/health`: `database` should say `connected` (the service built its tables).
   `databaseError` names the kind of failure; `DB_DEBUG=1` adds MySQL's own message and the settings (only the
   password's length). Remove `DB_DEBUG` again afterwards.
5. **HTTPS only:** the admin password and the device tokens must never travel over plain `http://`. Redirect HTTP
   to HTTPS in front of the service and check that `http://sync.example.org/health` ends up on `https://`. The
   service sends its own `Strict-Transport-Security`, so browsers keep to HTTPS even when the main domain's header
   leaves out subdomains.
6. **Behind a reverse proxy**, it must add the caller's real address as the last entry of `X-Forwarded-For`
   (nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`): the limit on wrong codes counts per
   address. **Without one**, set `BEHIND_PROXY=0`: the service then goes by the connection's own address and ignores
   that header. Don't set it behind a proxy, or all players count as one address.
7. **Players:** open `https://sync.example.org/admin` and type the admin password. Each campaign is drawn as a
   table with only the people who play in it: pick its game master at the head, and tick the players in the window
   that "Add player" (or any seat) opens. Players of other groups can join too, with the code they already have.
   Each campaign has its own Lager.
   "Invite a player" makes an invite link, shown once: the player opens it, and the app makes their code on their
   own device (the admin never sees it). The link works once, for 7 days. "New link" does the same for a lost code
   and signs out all their devices once it is used. "New code" is for a link that won't open: it shows the admin a
   four-word code, once, to pass on, and the player types it on the app's start page ("Type your code"). It turns
   off an open link and the old code and signs out the player's devices at once, so it asks first when there are
   any. "Remove" asks once more, then deletes the player with their
   devices and characters at the service (each device keeps its own copies in its browser). Without a campaign, an
   older app's Lager is the player's oldest campaign.

**Updates** (a new `dist/app.cjs` only): upload it over the old one, restart the app and check `/health`. The
database tables stay as they are; new tables and columns are added on the first request after the restart. Then
**check the commit on `/health`**: `commit` must be the one you built from (the build prints it), and `built` its
build time. An old commit there means the old bundle still runs: restart again. The admin page names the same build
at its foot. A commit ending in `-modified` was built from files that differed from that commit; upload only bundles
built from a committed state.

### Where the database runs on another server

Some web hosts (with Plesk, for example) keep MySQL on a server of its own, not on the webspace. Then:

- `DB_HOST` is that server's name (phpMyAdmin shows it in its top line, "Server: …:3306", without the port).
  `localhost` or `127.0.0.1` reach a different MySQL, where the user doesn't exist (`ER_ACCESS_DENIED_ERROR`).
- The host may put a customer number in front of the names: `DB_NAME` and `DB_USER` like `k123456_mpmb`.
- "Local connections only" isn't possible: allow the service's address (the one after the `@` in an "Access
  denied" message), better only that one (next section).
- With Plesk's Node.js (Phusion Passenger), environment changes count only after **OK** and then Restart App.
  Passenger starts the app at the next request, which sometimes takes a visit to another page of the webspace
  before `/health` shows the new values.

## Allow only the service's address at the database

While the database user may log in from "any host", the password is all that keeps the internet out. Limit it to
the service's address:

1. Set `DB_DEBUG=1` and restart the app.
2. Open `https://sync.example.org/health`. With `database: connected` it shows `databaseDebug.connectedAs`, like
   `k123456_mpmb@203.0.113.7`: the part after the `@` is the address the database sees the service come from.
3. At the database's user (`DB_USER`, in Plesk under Databases): under the hosts allowed to connect, replace "any
   host" (`%`) with that address. Keep the user's password as it is.
4. Remove `DB_DEBUG` and restart the app. `/health` must show `database: connected` and no `databaseDebug`.

If `/health` then says `unreachable` with `ER_ACCESS_DENIED_ERROR`, the service came from another address than
step 2 showed (the host moved the webspace, say): set `DB_DEBUG=1` again, and MySQL's message on `/health` names the
address it saw; allow that one instead. A move of the webspace needs this again.

## Try it locally

```sh
pnpm build:server                        # bundles server/*.ts into server/dist/app.cjs
DB_HOST=localhost DB_NAME=mpmb DB_USER=mpmb DB_PASSWORD=… ADMIN_PASSWORD=… node server/start.cjs
```

Then `http://localhost:3000/health` and `/admin`. Add `ALLOWED_ORIGINS=http://localhost:5173` so the app's dev
server may call it, and `VITE_SYNC_URL=http://localhost:3000 pnpm dev` points the app at it (the app's own
Content-Security-Policy only applies on the webspace, through `public/.htaccess`).

## Tests

`pnpm test` runs the pure tests (`attempts.test.ts`, `codes.test.ts`, `health.test.ts`, `http.test.ts`) everywhere. The tests that drive the service
against a real MySQL or MariaDB run with **`pnpm test:db`** (`tools/test-db.ts`), and `pnpm test` skips them:

- `sync.test.ts`: the whole service, in `TEST_DB_NAME`.
- `lager.test.ts`: the Lager, in `TEST_LAGER_DB_NAME`.
- `offers.test.ts`: hand-outs and "Your turn", in `TEST_OFFERS_DB_NAME`.
- `test/sync-real.test.ts`: the app's sync (`src/sync/`) and Lager against this service, so the two can't drift
  apart while each passes its own tests against a stand-in (`test/fake-sync.ts`), in `TEST_APP_DB_NAME`.

Each wipes its tables, so each needs an empty database of its own (Vitest runs the files side by side). `pnpm
test:db` uses these local defaults unless the `TEST_*` variables are set (the deploy runs it against a MariaDB
service container, `.github/workflows/deploy.yml`), and fails rather than skips when the database isn't there. Run
it for every change in `server/`, `src/sync/`, `src/lager/` or `test/fake-sync.ts` (`CLAUDE.md`, "Checks"). Set up
once, in a cloud session:

```sh
apt-get update && apt-get install -y mariadb-server && service mariadb start
mariadb -e "CREATE DATABASE mpmb_test; CREATE DATABASE mpmb_lager_test; CREATE DATABASE mpmb_app_test;
  CREATE DATABASE mpmb_offers_test; CREATE USER 'mpmb'@'localhost' IDENTIFIED BY 'mpmb-test'; GRANT ALL ON mpmb_test.* TO 'mpmb'@'localhost';
  GRANT ALL ON mpmb_lager_test.* TO 'mpmb'@'localhost'; GRANT ALL ON mpmb_app_test.* TO 'mpmb'@'localhost';
  GRANT ALL ON mpmb_offers_test.* TO 'mpmb'@'localhost';"
pnpm test:db
```

The Lager's ops, its shape and its limits are written once, in `src/lager/protocol.ts`, which both
`server/lager.ts` and the app's `src/lager/lager.ts` import.

## Why it's built this way

- **No framework:** a handful of routes on `node:http`. Two libraries: `mysql2` (the database) and
  `@scure/bip39` (its 2048-word list for the codes); esbuild bundles both, so the upload is three files.
- **Its own subdomain:** many hosts' Node.js runs per domain or subdomain, so the app calls it from another origin.
  Answers allow the app's origin (CORS, with the methods and headers a JSON request with a token needs) and say
  they may be read across origins (`Cross-Origin-Resource-Policy`), which the app's `Cross-Origin-Embedder-Policy`
  needs. Only the origins in `ALLOWED_ORIGINS` are allowed (`server/http.ts`); none is built in.
- **Times as milliseconds** in BIGINT columns: no time zone between the service, MySQL and the devices.
- **Tables built by the service** on its first request (`db.ts`, one step per schema version): nothing to run by
  hand at the database.
- **The admin page posts a plain form**, without scripts, under a strict Content-Security-Policy.

## What the app does with it

- The app learns the service's address when it is built (`VITE_SYNC_URL`, `src/sync/api.ts`); a build without it
  has no sync. This repository's deploy sets `https://sync.remph.de` (`.github/workflows/deploy.yml`).
- The app's Content-Security-Policy (`public/.htaccess`) allows `connect-src` to the service (`https://sync.remph.de`
  in this repository; your own when you host it, `docs/self-hosting.md`). Its worker,
  which runs MPMB's and the players' add-on scripts, has no `fetch` (`src/worker/lockdown.ts`), so an add-on script
  can't reach the service.
- Saves go out at most every 5 seconds, with `data` gzipped (CompressionStream, as `gz:` plus base64). Bodies are
  limited to 12 MB.
- A character open for editing holds a lease, renewed every 45 seconds. Another device asks "Read only or Take
  over?"; a device that loses its lease turns read only.

## Backups

What lives where, and how each part comes back:

- **Characters** are safe without the service: every device keeps its own copy in its browser, players can save
  backup files, and the service keeps only the newest copy of each. A lost database costs no character; the
  devices send theirs again after the players type their codes once more.
- **Players, codes and devices** are only in the database. Without it, add the players again on `/admin` and send
  them new invite links.
- **The Lager is only in the database.** Its way back without the database: "Save a copy" at the end of the Lager
  panel downloads the whole list as a file; into an empty Lager, "Import a list" reads such a file back. Save a
  copy after each session that changed the Lager, until a database backup is known to work.

The database itself (the one `DB_NAME` names):

1. **Backups:** include the database in your host's scheduled backups and check that they really take it (on hosts
   where MySQL runs on another server, they may not). A by-hand backup: phpMyAdmin's "Export" (SQL), or
   `mysqldump`.
2. **Restore:** restore only that database from a backup (or import the exported SQL into the emptied database),
   then restart the app and check `/health`. The service keeps its tables as they are and adds missing ones on the
   first request.
3. **After a restore,** the Lager is as old as the backup: changes since then come back only from a newer saved
   copy (into an empty Lager) or by hand. Characters lose nothing: every device still has its own copy.
