# MPMB Web sync service

A small Node program with a MySQL or MariaDB database. It lets a player's characters follow them to every device, holds
the group's Lager and carries hand-outs and "Your turn". This page is for people who work on it.

**You only want to run it?** [Run the sync service](../docs/sync-service.md) has the setup, the settings, updates, backups
and how to [allow only the service's address at the database](../docs/sync-service.md#allow-only-the-services-address-at-the-database).

## Run it locally

You need a MySQL or MariaDB with an empty database.

```sh
pnpm build:server   # bundles server/*.ts into server/dist/app.cjs
DB_HOST=localhost DB_NAME=mpmb DB_USER=mpmb DB_PASSWORD=… ADMIN_PASSWORD=… \
  APP_URL=http://localhost:5173/ ALLOWED_ORIGINS=http://localhost:5173 BEHIND_PROXY=0 \
  node server/start.cjs
```

Then start the app in a second terminal and point it at the service:

```sh
VITE_SYNC_URL=http://localhost:3000 pnpm dev
```

`http://localhost:3000/health` shows whether the database answers, `/admin` makes the first player.

## Tests

`pnpm test` runs the tests that need no database. **`pnpm test:db`** runs the service against a real one:

| Test                     | What it covers                                                             | Its database (`TEST_…`) |
| ------------------------ | -------------------------------------------------------------------------- | ----------------------- |
| `sync.test.ts`           | The whole service                                                          | `TEST_DB_NAME`          |
| `lager.test.ts`          | The Lager                                                                  | `TEST_LAGER_DB_NAME`    |
| `offers.test.ts`         | Hand-outs and "Your turn"                                                  | `TEST_OFFERS_DB_NAME`   |
| `test/sync-real.test.ts` | The app's own sync code against this service, so the two can't drift apart | `TEST_APP_DB_NAME`      |

Run it for every change in `server/`, `src/sync/`, `src/lager/` or `test/fake-sync.ts`. It fails when a database is
missing, while `pnpm test` quietly skips these tests.

Set up once, on Debian or Ubuntu. These are the names and the password `pnpm test:db` expects (`tools/test-db.ts`):

```sh
apt-get update && apt-get install -y mariadb-server && service mariadb start
mariadb -e "CREATE USER 'mpmb'@'localhost' IDENTIFIED BY 'mpmb-test';"
for db in mpmb_test mpmb_lager_test mpmb_app_test mpmb_offers_test; do
  mariadb -e "CREATE DATABASE $db; GRANT ALL ON $db.* TO 'mpmb'@'localhost';"
done
pnpm test:db
```

> [!WARNING]
> The tests wipe the tables of their databases. Never point them at one you need.

## How it works

- **Codes.** A player has one four-word code ("orbit-hazard-melt-ripple"). The invite link makes it on their device, and
  the database keeps only a slow hash of it (scrypt). A device sends the code once and gets a token for everything after.
- **Wrong codes.** After 10 from one address, that address waits up to a quarter of an hour. There are wider limits on top
  (`attempts.ts`).
- **Characters.** A character is two parts the service never reads: `meta` (for the character list) and `data` (the sheet,
  gzipped). Every save names the version it started from. If a newer one exists, the answer is `409` and the app keeps the
  losing copy as a restore point. A deleted one stays as a mark without its content.
- **"Open on another device".** An open character is held with a lease, renewed every 45 seconds and gone 2 minutes after
  the last renewal. Another device gets `423` and can read the character or take it over.
- **The Lager.** Changes come as small steps (`ops`). Counts and gold move by differences, so two players' "+1" at the same
  moment both count. For a name, place or note, the last change wins. A request counts as a whole or not at all.
- **Limits.** What one player and one Lager may keep has limits, far above what a group uses (`CAPS` in `sync.ts`,
  `LAGER_LIMITS` in `src/lager/protocol.ts`). Whatever is over one already still opens and can get smaller.
- **Hand-outs.** The game master offers an item to a campaign or gives it to one player. At most 20 may wait for answers.
- **Asking for news.** An open page asks `GET /news` every 5 seconds and reads the Lager again only when its version is new.
- **Retries are safe.** The app gives a Lager change or a new hand-out an id (`request`) and sends the same one again. The
  service applies it once.

## Routes

Bodies and answers are JSON, except for the two pages. An error is `{error: "…"}`. Paths may also start with `/api`.

**Without signing in**

| Route          | Body               | Answer                                                             |
| -------------- | ------------------ | ------------------------------------------------------------------ |
| `GET /health`  |                    | `runner`, `uptime`, `commit`, `built`, `database`                  |
| `POST /login`  | `{code, device}`   | `{token, player, device}`; `401` wrong code, `429` wait            |
| `POST /invite` | `{invite}`         | `{player, expires, campaigns}`: what the link is for; `401`, `429` |
| `POST /join`   | `{invite, device}` | `{code, token, player, device, campaigns}`; `401`, `429`           |
| `/admin`       | a form             | The admin page, as HTML                                            |
| `GET /`        |                    | The front page, as HTML: a button to the app (`APP_URL`)           |

The two pages load their letters from `/admin/fonts/` and their pictures from `/favicon.svg` and `/logo/`.

Everything below needs `Authorization: Bearer <token>`.

**Player and devices**

| Route                 | Answer                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /campaigns`      | `{campaigns: [{id, name, group, gm, leads, players}]}`; its game master also gets `characters: [{name, player}]` |
| `GET /devices`        | `{player, devices: [{id, name, created, lastSeen, current}]}`                                                    |
| `DELETE /devices/:id` | `204`: that device is signed out                                                                                 |

**Characters**

| Route                          | Body                    | Answer                                                   |
| ------------------------------ | ----------------------- | -------------------------------------------------------- |
| `GET /characters`              |                         | `{characters: [{id, version, deleted, meta, lease, …}]}` |
| `GET /characters/:id`          |                         | The same for one, plus `data`                            |
| `PUT /characters/:id`          | `{version, meta, data}` | `{version, updated}`; `409` newer version, `423` held    |
| `DELETE /characters/:id`       | `{version}`             | `{version, updated}`; it stays as a mark for the others  |
| `POST /characters/:id/lease`   | `{takeOver?}`           | `{since, until}`; `423` with `lease` when held elsewhere |
| `DELETE /characters/:id/lease` |                         | `204`                                                    |

**The Lager**

| Route                           | Body                        | Answer                                                    |
| ------------------------------- | --------------------------- | --------------------------------------------------------- |
| `GET /lager?campaign=c&since=n` |                             | Campaign `c`'s Lager; only `{version}` while still at `n` |
| `POST /lager`                   | `{campaign, ops, request?}` | The Lager afterwards; `400` with the bad op's `index`     |

The ops and limits are in `src/lager/protocol.ts`, which the service and the app both import. Without a campaign, the
player's oldest one is meant.

**Hand-outs and turns** (GM: only the campaign's game master, others get `403`)

| Route                     | Who    | Body                                                            | What it does                                      |
| ------------------------- | ------ | --------------------------------------------------------------- | ------------------------------------------------- |
| `GET /news?lager=c`       | all    |                                                                 | `{offers, turns, lager}`: `lager` is its version  |
| `GET /offers`             | all    |                                                                 | Running hand-outs, and those of the last hour     |
| `POST /offers`            | GM     | `{campaign, name, rarity?, note?, to?, request?}`               | Offers an item, or gives it to the player `to`    |
| `POST /offers/:id/answer` | asked  | `{want}`                                                        | Want or Pass; `409` once it isn't open            |
| `POST /offers/:id/roll`   | asked  |                                                                 | This player's d20, rolled by the service          |
| `POST /offers/:id/decide` | GM     | `{winner}`, `{roll: true}`, `{lager: true}` or `{cancel: true}` | Picks a winner, starts a roll-off, or ends it     |
| `POST /offers/:id/taken`  | winner | `{place, name?}`                                                | The item is in a character; the Lager lists it so |
| `GET /turns`              | all    |                                                                 | Where this player has the turn or is next         |
| `PUT /turns/:campaign`    | GM     | `{round, now, nowName, next, nextName}`                         | Whose turn it is                                  |
| `DELETE /turns/:campaign` | GM     |                                                                 | The fight ended                                   |

## Why it's built this way

- **No framework, three files to upload.** A handful of routes on `node:http`. esbuild bundles the two libraries: `mysql2`
  and the word list of `@scure/bip39`.
- **A (sub)domain of its own.** Many hosts run Node.js per domain. The app therefore calls it from another origin, and only
  the origins in `ALLOWED_ORIGINS` may read the answers (`http.ts`).
- **It builds its own tables,** one step per schema version (`db.ts`), on the first request after a start.
- **Times are milliseconds** in BIGINT columns, so no time zones get in the way.
- **The admin page is a plain form** without scripts, under a strict Content-Security-Policy.
- **Add-on scripts can't reach it.** They run in the app's worker, which has no network (`src/worker/lockdown.ts`).

The app's side is in `src/sync/`. It works on its own copy in the browser and sends changes at most every 5 seconds.
