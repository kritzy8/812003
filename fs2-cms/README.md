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

### Migrate an existing CMS database

Save browser edits locally, then export the database with `node fs2-cms/backup.mjs export --gzip` using its existing `CMS_DATA` setting. Save the binary output as `fs2-data.sqlite.gz` using a binary-safe redirect. Keep this compressed backup separate from the application source and transfer it privately. The backup contains the current published content, saved drafts, history, private plans, and managed media.

On a fresh Docker host, configure `.env` as above. Build the image, restore the verified backup into the named volume, and then start the service:

```sh
docker compose build fs2
docker compose run --rm --no-deps -T fs2 node fs2-cms/backup.mjs restore < "$HOME/fs2-data.sqlite.gz"
docker compose up -d
docker compose ps
```

For an existing production instance, stop the service and create a fresh backup before restoring. Keep the source checkout and the database backup outside any public document root. Local Windows testing can continue with its own database and the `Start FS2 CMS.cmd` launcher.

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
- History keeps 50 workspace revisions. Restore replaces saved drafts and private plans with the selected workspace. Review it before publishing. Previously published image URLs remain accessible unless manually archived and removed. New uploads get unique URLs and stay private until referenced by a publication.
- A stale tab cannot overwrite another save. Copy unsaved work before reloading. Sessions expire after eight hours or a restart. To retry a save after expiry, sign in in another tab first.

## Export for FileZilla (local static hosting)

The Windows launcher enables static deployments under `%LOCALAPPDATA%\FrozenServer2-Local\Deployments\Static`. The CMS creates an upload-ready release on startup and after every successful publication. The **Deployment** button in the workspace bar shows the newest successful export, its path, date and size, and the previous successful release. **Rebuild deployment** includes frontend changes even when there are no saved drafts. It also retries a failed export. A failed export does not undo a local publication or replace the last successful package.

1. Open **Deployment** and copy the ready-to-upload folder path. Paste it into FileZilla's **Local site** field.
2. Open the existing remote web root (the folder containing `frozenserver2` and `webapp`). Upload the two folders from the package, merging their contents and overwriting the corresponding files. The package contains only the FS2 website and `webapp/transit/fs2-network.json`; keep unrelated website folders in place.
3. Verify the public site after the upload completes. The CMS cannot confirm an external FileZilla transfer.

Each release includes public templates, scripts, styles, images, all current generated data, the matching atlas and transit network, and public media stored in SQLite. The exporter verifies the published imagery references and expected world tiles before completing a release. Its HTML and module references have content-based cache keys, including the map atlas and imagery loader, so there is no need to edit the cache keys manually. The upload folder contains no manifests, credentials, SQLite backups, drafts or private plans. The release manifest is stored alongside the upload folder. Completed releases remain available until removed locally; keep the prior known-good release for rollback.

For a direct Node start, set `STATIC_EXPORT_DIR` to an absolute directory outside the public website source. Leave it unset on the eventual server-hosted CMS to disable static exports. The database remains the source of truth in both modes.

## Review and archive media

Choose **Storage → Review and archive media** to scan saved content. Active URLs appear on the live site. Draft URLs appear in saved drafts. Protected URLs include earlier revisions, private plans, unpublished uploads, bundled files and the rest of any referenced world import. Shared bytes count toward reclaimable space only when the entire group holds the last URLs for those bytes. SQLite overhead can change the final disk savings.

1. Save edits in every tab. Check old links before removing anything. The scan cannot see external references or unsaved changes. Removing a group takes its public URLs offline immediately.
2. Choose **Download archive** for one group. Keep its `.fs2media` file off the server. It includes all the images needed to restore that group, even those that share bytes with other groups.
3. Choose **Choose file to remove**, select the saved file and confirm. The CMS rechecks eligibility and the file contents before removing any URLs. The database may pause briefly for compaction.
4. To bring those URLs back, open the same review and select **Choose file to restore** next to the archived group. Use the exact file. The CMS verifies it against the record kept in this database and rejects conflicts.

Backups made after removal include the archive record. Keep the downloaded files alongside your backups, since the database alone cannot restore removed images. The transfer limit is 200 MB per archive. The CMS never schedules removals automatically.

## Backups and updates

Keep a verified pre-upgrade export and allow extra disk space for migration and compaction. Run one CMS instance. First startup converts older databases transactionally, verifies the contents and compacts SQLite. Revisions use fast gzip compression. Each media URL keeps its own publication flag and shares identical image bytes. **Storage** in the editor shows database size, history, media usage, reusable space and the temporary write log.

Restore accepts raw SQLite and gzip files automatically. Omit `--gzip` for raw SQLite. Older builds require the pre-upgrade database. To roll back, stop the service, restore the pre-upgrade snapshot with the updated restore command, then start the old build. Preserve any newer changes in a separate backup first.

The named volume `frozenserver2_database` holds `fs2.sqlite`, including live data, drafts, history, private plans and managed media. Keep backups off the server along with a separate copy of the checkout and settings. From `fs2-cms/` in a POSIX shell, export a consistent online snapshot.

```sh
umask 077
backup="$HOME/fs2-$(date +%Y%m%d-%H%M%S).sqlite.gz"
docker compose exec -T fs2 node fs2-cms/backup.mjs export --gzip > "$backup" && gzip -t "$backup"
```

To restore, take a fresh backup first. Replace the filename below with a trusted backup. This replaces the whole database including live content.

```sh
docker compose stop fs2
docker compose run --rm --no-deps -T fs2 node fs2-cms/backup.mjs restore < "$HOME/fs2-YYYYMMDD-HHMMSS.sqlite.gz" && docker compose up -d
```

For normal updates, back up, update the checkout, and run `docker compose up -d --build`. Avoid `docker compose down -v` because it deletes the database volume.

## Local checks

On the owner's Windows machine, double-click `Start FS2 CMS.cmd` in the repository root to start the local CMS and open the editor. The launcher uses the existing database and password under `%LOCALAPPDATA%\FrozenServer2-Local`. If the CMS is already running, it opens the editor directly. Close the server console or press Ctrl+C there to stop a server started by the launcher.

With Node 24.15 or later, run `node --test fs2-cms/test.mjs` from the checkout root. Tests create and remove temporary databases and bind ephemeral loopback ports. To run locally without Docker, use a private directory outside the checkout as `CMS_DATA`, set `ADMIN_PASSWORD`, and run `node fs2-cms/server.mjs`. Wiki uploads and world tiles require Python with Pillow and WebP support.
