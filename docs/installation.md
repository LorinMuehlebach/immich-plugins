# Installation

The loader (`immich-plugin-loader`) is a container that sits in front of Immich, on Immich's
port. It serves every plugin under its own path, adds the plugins' buttons to Immich's pages, and
passes everything else (the web app, the API, the mobile apps' uploads) on to Immich unchanged.

## Install the loader

1. In the `docker-compose.yml` you run Immich with, add the loader under `services:`, indented
   like `immich-server`:

   ```yaml
     immich-plugin-loader:
       container_name: immich_plugin_loader
       image: ghcr.io/lorinmuehlebach/immich-plugin-loader:latest
       ports:
         - '2283:80'
       environment:
         PLUGINS: ''
       depends_on:
         - immich-server
       restart: always
   ```

2. Take the port away from `immich-server`: remove or comment out its `ports:` lines.

   ```yaml
     immich-server:
       # ... unchanged ...
       # ports:
       #   - '2283:2283'
   ```

3. Start it: `docker compose up -d`.

Port 2283 now leads to the loader, which passes everything on to Immich. The address, the mobile
apps and logins stay as they were. Open `<your-immich>/immich-plugins/`: it lists the plugins (none
yet) and the Immich version it found.

- **Your Immich container has a different name:** set `IMMICH_URL`, for example
  `IMMICH_URL: http://my-immich:2283` (the default is `http://immich-server:2283`).
- **A reverse proxy reaches Immich by container name** (for example Traefik labels on
  `immich-server`, or `proxy_pass http://immich-server:2283`): point it at
  `immich-plugin-loader`, port 80. It must keep `X-Forwarded-Proto`, WebSockets and large uploads
  ([deploy/snippets/](../deploy/snippets/README.md)).
- **HTTPS on a home network:** [deploy/https/](../deploy/https/README.md).

## Add a plugin

A plugin is a container (sometimes more than one) plus an entry in `PLUGINS`.

1. Add the plugin's service as its documentation says, **without `ports:`**. The loader reaches it
   on Docker's network. For example:

   ```yaml
     immich-raw:
       container_name: immich_raw
       image: ghcr.io/lorinmuehlebach/immich-raw:latest
       restart: always
   ```

2. Add it to the loader's `PLUGINS`: `name=http://<service>:<port>`, separated by commas. The name
   is the plugin's path (`/immich-raw/`), and its documentation says which to use.

   ```yaml
       environment:
         PLUGINS: immich-raw=http://immich-raw:80,immich-video=http://immich-video:80
   ```

3. `docker compose up -d`, then reload Immich in the browser. The plugin's buttons appear, and
   `/immich-plugins/` shows it as **Running**.

The loader checks every plugin once a minute. A plugin that starts after the loader shows up within
a minute, without restarting the loader. Changing `PLUGINS` recreates the loader container, which
takes a second or two.

**Plugin containers from before the loader** (immich-raw and immich-video used to take port 2283
themselves): remove their `ports:` lines and `IMMICH_URL` settings. They work behind the loader
unchanged.

## Your own start page

By default `/` is Immich's: it goes to the timeline, or to the login. The loader can show your own
page there instead, for example a page with links to the other services in your home network, or
send `/` somewhere else. Set `LANDING` on the loader:

- **`LANDING: page`** shows `index.html` from a directory you mount at `/landing`:

  ```yaml
    immich-plugin-loader:
      environment:
        LANDING: page
      volumes:
        - ./start:/landing:ro
  ```

  The page becomes part of Immich's installed app: the loader adds Immich's manifest and the
  Home Screen tags to it. The app installs from it and opens on it (the manifest's start page is
  `/`). Link Immich as `/photos` (or `/albums`, `/map` and so on). The directory's other files
  (a second page, pictures, a stylesheet) are served at `/immich-plugins/landing/`. Relative links
  such as `more.html` reach them: on `/` the loader adds `<base href="/immich-plugins/landing/">`
  right after `<head>`. Write `<head>` without attributes for that, and put the tags in a
  `</head>`. A link back to `./` lands on `/`. Links to other addresses (another service, another
  port) open outside the app.
- **`LANDING: /albums`**, or any path on Immich's address, or **`LANDING: https://…`**: `/`
  redirects there (302). The app opens there too. An Immich page or a plugin page stays part of
  the app. A page served by something else on the same address (your reverse proxy's own pages,
  for example) doesn't, unless that page links `/manifest.json` itself. For a page of your own,
  use `LANDING: page`.

Only `/` itself changes. Immich's pages, its API and the mobile apps are unaffected. If `LANDING`
can't be read, or `/landing/index.html` is missing, the loader logs why and `/` stays Immich's.

## Update

- **A plugin:** `docker compose pull <service> && docker compose up -d <service>`. Its new
  buttons appear after a reload of Immich's page. The loader has no cache to clear: it adds the
  plugin's version to the script's address.
- **The loader:** `docker compose pull immich-plugin-loader && docker compose up -d
  immich-plugin-loader`.
- **Immich:** as usual. The status page warns when the running Immich isn't one a plugin was tested
  with. The plugin still loads; if its buttons are missing, wait for an update of the plugin.

## Remove a plugin

1. Remove it from `PLUGINS` and remove its service.
2. `docker compose up -d --remove-orphans`.

What the plugin stored in Immich stays there (asset metadata under keys starting with its name,
and any photos or videos it saved), so it is still there if you add the plugin again.

## Remove the loader

Give port 2283 back to `immich-server` (its `ports:` lines), remove the loader's service, and run
`docker compose up -d --remove-orphans`. If your reverse proxy pointed at the loader, point it at
`immich-server:2283` again. Plugins stop working until they have their own route again.

## If something doesn't work

- **`/immich-plugins/` says a plugin is "Not reachable":** the loader can't reach the address in
  `PLUGINS`. Check the service name and port, and that both are in the same compose file (or the
  same Docker network). `docker compose logs immich-plugin-loader` shows each change.
- **"Not loaded" with a reason:** the plugin's `plugin.json` is broken or needs a newer loader.
  Update the loader, or tell the plugin's author the reason shown.
- **Running, but no buttons:** reload the page. In the browser console, `[immich-plugins]` lines
  name the plugin and button that failed. Buttons are left out on shared links, in the trash and in
  the locked folder.
- **Uploads or live updates broke after adding the loader:** a reverse proxy in front probably
  dropped WebSockets or limits upload size. See the list under "A reverse proxy reaches Immich" above.
