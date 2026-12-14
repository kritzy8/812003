# 812003 portfolio editor

Run the main site and its private content editor on a Linux server with Docker Engine and Docker Compose v2. The public container runs Apache and PHP. The editor runs Node 24 as an unprivileged user. SQLite and media live in a private named volume. No database port or npm install is required.

## First start with Docker

Use a checkout of the **whole website** outside any existing document root. Include the public assets, root `.htaccess`, and the existing Link Center files under `api/`. The ignored local `_admin` folders and original photo archive can stay on your computer. The hosted editor has its own copy of the UI and a migration snapshot in `cms/seed.json`.

From the checkout on the server, run these commands in a POSIX shell. Keep the password in your password manager. The first command inside the subshell refuses to overwrite an existing configuration.

```sh
cd cms
(umask 077 && set -C && openssl rand -hex 32 | sed 's/^/ADMIN_PASSWORD=/' > .env)
```

Open `.env` privately to retrieve the password or replace it with your own unique password of at least 16 characters. The default addresses work with an SSH tunnel. For a live public site, add `SITE_ORIGIN=https://812003.xyz` to `.env` so the editor's preview buttons open the live domain. Omit trailing slashes.

Before switching traffic, copy the current server's Link Center configuration and data into `../api/config.php` and `../api/data/`. Keep a separate backup. The existing PHP app needs write access to its data folder and links file. On a standard Linux Docker installation the web user has UID 33. For a dedicated checkout using the default PHP storage path, run the following from `cms/`.

```sh
sudo chown 33:33 ../api/data ../api/data/links.json
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=30 editor web
```

The web service waits until the editor has populated the public volume. The host ports listen on loopback. For a private editor, run this from your own computer and keep the SSH connection open.

```sh
ssh -N -L 4173:127.0.0.1:4173 -L 8080:127.0.0.1:8080 user@your-server
```

Open [the editor](http://localhost:4173/_admin) and [the public site](http://localhost:8080/). Use the exact hostname in `ADMIN_ORIGIN`. The editor checks Host and Origin. It also accepts `/admin`. The public server denies `/_admin`.

## Public HTTPS

Point your existing HTTPS reverse proxy at `127.0.0.1:8080` for the site. Keep the editor on SSH, or add a separate hostname for it. For example, with Caddy on the Docker host, configure DNS for both names and use the following blocks. The redirect is optional.

```caddy
812003.xyz {
    redir /_admin https://admin.812003.xyz/_admin 302
    reverse_proxy 127.0.0.1:8080
}
admin.812003.xyz {
    reverse_proxy 127.0.0.1:4173
}
```

For the two-host setup set these lines in `.env` and run `docker compose up -d` again.

```dotenv
ADMIN_ORIGIN=https://admin.812003.xyz
SITE_ORIGIN=https://812003.xyz
```

Proxy the entire editor host and preserve the original Host header. Bypass CDN caching for that host. Set any proxy upload limit above 15 MB. Serve the site over HTTPS. The site's existing canonical URLs, sharing metadata and navigation use 812003.xyz. Check the Link Center's configured site URL when moving it behind a proxy.

Before directing public traffic to Docker, check both languages, a subpage, an image, and a known short link. The private paths below should return 403. Check the editor through its configured origin.

```sh
for route in / /th /me /th/me /me/msccoop /img/preview/main-thumbnail.webp /_admin /api/data/links.json /api/config.php
do
  curl -sS -o /dev/null -w "%{http_code} $route\n" "http://127.0.0.1:8080$route"
done
```

## Editing

- **Lists** manages English and Thai titles, descriptions, order, dates, page placement and links. Previous works appear on Me only. Publish updates the four Home and Me templates.
- **Subpages** creates one or two drafts. Edit sections, text, photos, YouTube videos, and Facebook or TikTok posts. Use `**bold**` and `[text](https://example.com)`. Existing flipbook markup is read-only. Publish each language before linking it from Lists. Remove list references before deleting a page.
- **Bio** updates the two shared profile fragments.
- **Thumbnails** changes sharing images for main-site pages, including novel pages. **Image files** shows preview image usage and lets you redraw generated designs. Uploaded images and regenerated files are public immediately, even if a page is still a draft. Use a new filename to keep an earlier image.
- **History** restores a complete content revision including drafts and image settings. The last 50 saves are kept. Restoring publishes immediately and creates a new revision. Binary images keep their latest bytes.
- A stale tab cannot overwrite a newer revision. If the editor reports a conflict, copy your changes and reload. Sessions expire after eight hours or when the editor restarts.

The first start imports 22 entries, 14 portfolio pages, the bios, thumbnail designs, and both managed image folders. Both Metro co-op pages use the full published content. Later builds preserve the database. The old local editor and its backups stay independent. The novel reader, web apps, and Frozen Server 2 are served from the checkout. Their internal content and the PHP short-link database have separate workflows.

## Backup, restore and updates

The `database` volume contains `portfolio.sqlite`, its journal files and all editor-managed image bytes. The `published` volume contains generated public output. Use one editor instance and local Docker volumes. Keep the checkout, `.env` and PHP data separately backed up. Never use `docker compose down -v` to update the app.

Run these commands on the Linux host from `cms/`. Use a new backup filename each time and copy successful backups off the server. The export uses SQLite's online backup API and can run while you edit.

```sh
umask 077
backup="$HOME/portfolio-$(date +%Y%m%d-%H%M%S).sqlite"
docker compose exec -T editor node cms/backup.mjs export > "$backup" && test -s "$backup"
```

To restore, first export the current state to another file. Use only a trusted backup. Stop both services, import the snapshot and rebuild the public output. Removing the generated volume clears any leftover public uploads and static files. The commands below assume the default Compose project name and a verified backup.

```sh
docker compose down
docker compose run --rm --no-deps -T editor node cms/backup.mjs restore < "$HOME/portfolio-YYYYMMDD-HHMMSS.sqlite"
# Continue only if the restore succeeded.
docker volume rm portfolio812003_published
docker compose up -d
```

For a normal update, back up, update the checkout while preserving PHP data, then run `docker compose up -d --build`. To remove retired static assets after a checkout change, recreate only the generated volume as above. If a CDN caches HTML or images, invalidate changed URLs after publishing.

## Local verification

With Node 24.15 or later, run `node --test cms/test.mjs` from the repository root. The tests use a temporary SQLite database and a disposable public directory. They exercise the request handler, migration, revisions, uploads, backups and restart recovery. Docker and reverse-proxy checks are separate.
