# Run the sync service

The sync service lets a player's characters follow them to every device. It also holds the group's shared item list (the
Lager) and carries hand-outs and "Your turn" from the game master to the players. It is optional: the app works without it.

**You need**

- the app on your own server ([Host it yourself](self-hosting.md)),
- Node 22 or newer on the server, or a web host that runs Node.js apps,
- MySQL or MariaDB,
- a (sub)domain with HTTPS, such as `sync.example.org`.

## 1. Make a database

An empty one, with a user of its own. The service builds its tables itself.

```sql
CREATE DATABASE mpmb;
CREATE USER 'mpmb'@'localhost' IDENTIFIED BY 'a long password';
GRANT ALL ON mpmb.* TO 'mpmb'@'localhost';
```

## 2. Build and upload

In your copy of the repository:

```sh
pnpm build:server
```

Upload these three files and keep their folders. There is no `npm install` on the server.

```
start.cjs           from server/
package.json        from server/
dist/app.cjs        from server/dist/
```

## 3. Set it up and start it

The service reads its settings from environment variables:

| Setting                             | What to put there                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `DB_HOST`                           | The database server, such as `localhost`                                                  |
| `DB_PORT`                           | Its port, if it isn't 3306                                                                |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | The database from step 1                                                                  |
| `ADMIN_PASSWORD`                    | A long password for the admin page                                                        |
| `APP_URL`                           | Your app's address, such as `https://example.org/mpmb/`. For invites and the front page   |
| `ALLOWED_ORIGINS`                   | Your app's origin, such as `https://example.org`. Separate several with commas            |
| `PORT`                              | Where the service listens, if not on 3000. A Node.js manager such as Plesk's sets it      |
| `BEHIND_PROXY`                      | `0` if no web server stands in front of the service (step 4)                              |
| `DB_DEBUG`                          | `1` to find a database problem ([below](#if-the-database-doesnt-connect)), then remove it |

Then start it:

```sh
node start.cjs
```

> [!IMPORTANT]
> Without `ALLOWED_ORIGINS`, browsers can't read the service's answers and nobody can sync. An origin has no path and no
> slash at the end.

## 4. Put it behind HTTPS

Codes, tokens and the admin password must never travel over plain `http://`. Let a web server take the HTTPS requests and
pass them on. With nginx:

```nginx
server {
  listen 80;
  server_name sync.example.org;
  return 301 https://$host$request_uri;
}

server {
  listen 443 ssl;
  server_name sync.example.org;
  # ssl_certificate and ssl_certificate_key go here.

  # A character with a portrait is a few megabytes; nginx allows 1 MB by default.
  client_max_body_size 12m;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

The `X-Forwarded-For` line matters: the service counts wrong codes per address and takes the last entry of that header as
the caller's address. If nothing stands in front of the service, set `BEHIND_PROXY=0`, and it uses the connection's own
address. Behind a web server, leave that setting out, or all players count as one.

## 5. Check it

Open `https://sync.example.org/health`:

| `database` says  | Meaning                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------- |
| `connected`      | It works, and the tables are built                                                      |
| `not configured` | `DB_HOST`, `DB_NAME`, `DB_USER` or `DB_PASSWORD` is missing                             |
| `unreachable`    | `databaseError` names the kind of problem, see [below](#if-the-database-doesnt-connect) |

The address without a path, `https://sync.example.org/`, shows a front page with a button to your app. If your host's
placeholder page is there instead, delete its `index.html` from the web folder.

## 6. Connect the app

1. In the app's `Content-Security-Policy`, put the service's address after `connect-src 'self'`
   ([where that is](self-hosting.md#2-set-the-headers)).
2. Build the app with the address, and upload it again:

   ```sh
   VITE_SYNC_URL=https://sync.example.org pnpm build
   ```

## 7. Invite your players

Open `https://sync.example.org/admin` and type the admin password.

1. Make a group, and in it a campaign.
2. Under **Invite a player**, type a name, tick their campaign and make the link. Send it to them.
3. The player opens the link, and the app makes their four-word code on their own device. You never see it.
4. Pick the campaign's **Game master**.

Good to know:

- An invite link is shown once, works once and runs out after 7 days.
- Each campaign has its own Lager. Players of other groups can join a campaign with the code they already have.

| Button       | When                     | What it does                                                                                          |
| ------------ | ------------------------ | ----------------------------------------------------------------------------------------------------- |
| **New link** | A player lost their code | Signs out all their devices once the link is used                                                     |
| **New code** | A link won't open        | Shows you a code to pass on. The old code, an open link and all their devices stop working right away |
| **Remove**   | A player leaves for good | Deletes them and their characters from the service. Each device keeps its own copies                  |

## Updates

1. `git pull`, `pnpm install`, `pnpm build:server`. The build prints the commit it was made from.
2. Upload `dist/app.cjs` over the old one and restart the service.
3. Open `/health`. `commit` has to be the one from step 1; if it isn't, the old file still runs, so restart again.

New tables and columns are added by themselves. A commit that ends in `-modified` was built from files you changed.

## Backups

| What                       | Where it lives                          | If the database is lost                                       |
| -------------------------- | --------------------------------------- | ------------------------------------------------------------- |
| Characters                 | On every device; the service has a copy | Nothing is lost: the devices send them again after signing in |
| Players, codes and devices | Only in the database                    | Add the players again and send new invite links               |
| The Lager                  | Only in the database                    | Gone, unless someone saved a copy                             |

- **Back up the database.** Include it in your host's scheduled backups and check that they really contain it, or run
  `mysqldump`.
- **Save the Lager too.** "Save a copy" at the end of the Lager downloads the whole list. "Import a list" reads it back
  into an empty Lager.
- **To restore,** import the backup into the emptied database, restart the service and check `/health`. The Lager is then
  as old as the backup.

## If the database doesn't connect

Set `DB_DEBUG=1`, restart the service and open `/health`. It now shows the database's own message and the settings, with
only the length of the password. Remove `DB_DEBUG` afterwards: anyone can open that page.

On shared web hosts, these are the usual reasons:

- **The database runs on another server.** `DB_HOST` is then that server's name, not `localhost`. phpMyAdmin shows it at
  the top ("Server: …:3306", without the port).
- **The names have a prefix.** Some hosts put a customer number in front: `k123456_mpmb`.
- **The user may only log in locally.** Allow the service's address (next section).
- **The old settings still run.** In Plesk, press OK after a change and then Restart App. The app starts with the next
  request, so open the page again.

## Allow only the service's address at the database

If the database is on another server and its user may log in from "any host", only the password keeps the internet out.
Limit it to the service's address:

1. Set `DB_DEBUG=1`, restart, and open `/health`. `connectedAs` shows something like `k123456_mpmb@203.0.113.7`. The part
   after the `@` is the address you need.
2. In the database user's settings, replace "any host" (`%`) with that address. Keep the password.
3. Remove `DB_DEBUG`, restart, and check that `/health` says `connected`.

If your host moves your webspace, the address can change and `/health` says `unreachable`. Then set `DB_DEBUG=1` again:
the message names the new address.

---

How the service works inside, its routes and its tests: [server/README.md](../server/README.md).
