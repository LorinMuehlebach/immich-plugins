# Architecture

How the loader and the kit are built, and the decisions behind them. What a plugin can rely on is
in [plugin-contract.md](plugin-contract.md).

## Why one loader

Each plugin used to ship its own copy of the same plumbing: an nginx front that serves the plugin
and adds a `<script>` to Immich's pages, the helpers for Immich's routes, selection and buttons,
and HTTPS. Running two plugins meant chaining their containers, the copies drifted apart, and
each plugin wrapped `fetch` and watched Immich's DOM on its own. The loader does these once for
every plugin.

## Decisions

1. **Names.** Repository `immich-plugins`; the kit on npm is `@immich-frontend-plugins/kit`;
   the images are `ghcr.io/lorinmuehlebach/immich-plugin-loader` and
   `ghcr.io/lorinmuehlebach/immich-plugin-loader-https`; the loader's own path is
   `/immich-plugins/`.
2. **The kit is on npm,** public and semver; plugins depend on a range. It is published from a
   compiled copy (`scripts/build-kit-package.mjs`, `.github/workflows/kit.yml` on a
   `kit-v<version>` tag). Inside this repository it is used as TypeScript source.
3. **The loader owns the DOM observer:** one `MutationObserver`, one set of history hooks and
   one `fetch` wrapper for all plugins. Plugins declare their buttons with `registerPlugin`.
4. **Plugins are installed as containers:** a compose service plus an entry in `PLUGINS`. Never
   from a web page: an admin session could otherwise put scripts into every user's pages.
5. **Server code runs only in plugin containers,** declared in `plugin.json` `services`. The
   loader proxies and health-checks them; it never runs plugin code. It stays small, because
   every Immich request passes through it, the mobile apps' uploads included.
6. **HTTPS: DuckDNS and Cloudflare DNS-01 only.** No local certificate authority. Your own
   reverse proxy is documented ([deploy/snippets](../deploy/snippets/README.md)), not shipped.
7. **Installing as an app extends Immich's app; there is no second one.** The loader adds to
   Immich's manifest and page head but leaves the rest as Immich sends it, and has no service
   worker over Immich's pages.
8. **Plugins run in Immich's pages, with the user's session.** Installing a plugin means trusting
   its author with the library. Ideas for knowing what a plugin runs, and for real isolation, are
   in the [roadmap](roadmap.md).

## Layout

```
packages/kit/        @immich-frontend-plugins/kit, no imports outside itself
  routes.ts          viewer routes, page context, excluded and safe paths
  dom.ts             every Immich selector (with the versions it was checked on), buttons, links
  selection.ts       the selection bar, selected ids, the shared download catcher
  handoff.ts         passing a selection to a plugin page, with expiry
  immich.ts          small Immich API helpers
  manifest.ts        checking plugin.json
  pwa.ts             isInstalledApp, openPluginPage
  register.ts        registerPlugin, a wrapper around window.__immichPluginLoader
  runtime.ts         the runtime: observer, buttons, selection. Used by loader.js, and bundled
                     into each plugin's inject.js for its standalone mode
  services.ts        serviceAvailable(name)
packages/loader/     loader.js, the userscript, and the container's entrypoint (src/host/)
apps/status/         /immich-plugins/: status of the plugins and install help
deploy/host/         the loader image: nginx and the entrypoint
deploy/https/        the HTTPS image: Caddy with DuckDNS and Cloudflare
deploy/snippets/     nginx and Caddy snippets for your own proxy
e2e/                 Immich, stub plugins and headless checks
demo/                a local Immich with both plugins and their example media
```

## How the loader works

- **The entrypoint** (`packages/loader/src/host/`, bundled to one `entrypoint.mjs`) runs before
  nginx, starts it and stays PID 1. It parses `PLUGINS` (`name=url,…`), writes one
  `location /<name>/` per plugin, and every 60 s fetches each `/<name>/plugin.json`, checks it with
  the kit, checks its services' health and Immich's version, and writes
  `/immich-plugins/plugins.json`. The locations don't depend on the manifest, so a plugin that is
  down still gets routed and answers once it is up; one started later appears without a restart.
- **nginx** passes everything else to Immich (WebSockets, `X-Forwarded-Proto`, no upload limit,
  no request buffering) and adds `<script defer src="/immich-plugins/loader.js">` and the iOS Home
  Screen tags Immich lacks to Immich's HTML with `sub_filter`.
- **`loader.js`** reads `plugins.json`, starts the runtime, and adds each running plugin's
  `inject.js`, each isolated, so one failing script doesn't stop the rest. Viewer buttons are
  sorted by `order`, then plugin name; a button whose callback throws is hidden and logged as
  `[immich-plugins] <name>:<id>`. Shared links, the trash and the locked folder get no buttons.
- **Immich's manifest** is rewritten with the plugins' `shortcut`s added; everything else stays
  as Immich sends it.
- **`LANDING`** gives `/` a start page of your own (or a redirect) that still carries Immich's
  manifest, so the app installs from it ([installation](installation.md#your-own-start-page)).
- **The status page** (`apps/status`) shows the secure context, whether it runs as the installed
  app, each plugin's version, status, services and Immich-version warning, and install help for
  the detected platform. It is linked from Immich's account menu.
