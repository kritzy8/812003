# Frozen Server 2

Run this project independently of the portfolio CMS. It has its own password, session cookie, ports and database. One Node 24 process serves two HTTP listeners. Only the editor listener can access drafts or accept changes. The site listener serves published content from SQLite and static assets from the image.

## First deployment

Use a Linux server with Docker Engine and Compose v2. Put the checkout outside any public document root. The build needs the sibling folders `fs2-cms/`, `frozenserver2/` and `webapp/transit/`. Leave the local `_admin` and `_originals` folders on your computer.

From the checkout run the following once. This creates a random password and refuses to overwrite an existing configuration.

```sh
cd fs2-cms
(umask 077 && set -C && openssl rand -hex 32 | sed 's/^/ADMIN_PASSWORD=/' > .env)
```

Read the password privately in `.env` or replace it with your own unique password of at least 16 characters. Single-quote custom values containing dollar signs or spaces. Keep the file private. You can change the password and run `docker compose up -d` again to reset sessions.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=30 fs2
```

The first start imports nine datasets from `seed.json` plus department logos, wiki images, maps and tiles. Later starts keep the database. Changes made in the old local admin after this snapshot do not sync. Website templates, styles, scripts, flags and other static assets stay in the checkout. Linked documents remain on their original hosts.

Both ports bind to loopback. For a private setup, open a tunnel from your computer and keep it running.

```sh
ssh -N -L 4174:127.0.0.1:4174 -L 8081:127.0.0.1:8081 user@your-server
```

Open the [editor](http://localhost:4174/frozenserver2/_admin) and [site](http://localhost:8081/frozenserver2/). Use the exact editor hostname in the configuration. Stop the old local admin if it occupies port 4174.

## Connect to the existing domain

Route the public FS2 pages and network JSON to port 8081 **before** the main website fallback. Preserve the path prefix. This example uses Caddy on the Docker host. Merge these routes into your existing domain block and keep any other rules, including existing short links.

```caddy
812003.xyz {
    @fs2 path /frozenserver2 /frozenserver2/* /webapp/transit/fs2-network.json
    handle @fs2 {
        reverse_proxy 127.0.0.1:8081
    }
    handle {
        reverse_proxy 127.0.0.1:8080
    }
}
```

Set `SITE_ORIGIN=https://812003.xyz` in `.env` and run `docker compose up -d`. Leave the editor on SSH, or give it a separate HTTPS hostname with its own DNS record. For the following optional block also set `ADMIN_ORIGIN=https://fs2-admin.812003.xyz`. Origins must have no path or trailing slash.

```caddy
fs2-admin.812003.xyz {
    reverse_proxy 127.0.0.1:4174
}
```

Preserve Host, bypass caches for the editor, and allow upload sizes and timeouts suitable for your maps. World images are limited to 200 MB and 300 million pixels. Large exports can need several GB of RAM and take up to 20 minutes. The image includes Pillow for wiki conversion and tile generation. Keep one running instance.

Check the live home, news, wiki, map and transit network. The public `/frozenserver2/_admin` path should return 404. The logged-in editor URL on the separate host uses the same path.

## Editorial workflow

- Save a draft in News, Announcements, Departments, Laws, Elections, Addresses, Maps, Wiki or Transit. Preview shows the saved workspace. Refresh an already open preview after saving. The Transit editor previews its own network and signs.
- Review the section names in the top bar. **Publish drafts** makes all saved drafts live together. Unsaved text stays in the tab. **Discard drafts** resets every saved section to its live version. Transit plans stay private.
- History keeps 50 workspace revisions. Restore replaces saved drafts and private plans with the selected workspace. Review it before publishing. Previously published image URLs remain accessible. New uploads get unique URLs and stay private until referenced by a publication. Unused images are retained, so monitor disk space.
- A stale tab cannot overwrite another save. Copy unsaved work before reloading. Sessions expire after eight hours or a restart. To retry a save after expiry, sign in in another tab first.

## Backups and updates

The named volume `frozenserver2_database` holds `fs2.sqlite`, including live data, drafts, history, private plans and managed media. Keep backups off the server along with a separate copy of the checkout and settings. From `fs2-cms/` in a POSIX shell, export a consistent online snapshot.

```sh
umask 077
backup="$HOME/fs2-$(date +%Y%m%d-%H%M%S).sqlite"
docker compose exec -T fs2 node fs2-cms/backup.mjs export > "$backup" && test -s "$backup"
```

To restore, take a fresh backup first. Replace the filename below with a trusted backup. This replaces the whole database including live content.

```sh
docker compose stop fs2
docker compose run --rm --no-deps -T fs2 node fs2-cms/backup.mjs restore < "$HOME/fs2-YYYYMMDD-HHMMSS.sqlite" && docker compose up -d
```

For normal updates, back up, update the checkout, and run `docker compose up -d --build`. Avoid `docker compose down -v` because it deletes the database volume.

## Local checks

With Node 24.15 or later, run `node --test fs2-cms/test.mjs` from the checkout root. Tests create and remove temporary databases and bind ephemeral loopback ports. To run locally without Docker, use a private directory outside the checkout as `CMS_DATA`, set `ADMIN_PASSWORD`, and run `node fs2-cms/server.mjs`. Wiki uploads and world tiles require Python with Pillow and WebP support.
