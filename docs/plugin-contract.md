# Plugin contract (v1, draft)

What a plugin provides so the loader can install it, and what the loader gives plugins in
return. It grew out of `docs/plugin-contract.md` in immich-video. **This file is now the source
of truth;** once phase 3 is done, immich-video's copy is replaced by a link here.

A plugin is a **frontend plugin** for Immich: a web app served on Immich's own address under its
own path. The browser sends Immich's session cookie with every request, so the app uses the
user's existing Immich login and calls Immich's API directly (Immich doesn't allow cross-origin
API calls). The plugin also declares buttons, and the loader puts them in Immich's pages.

## What a plugin container serves

A plugin is one or more Docker containers. The main one answers HTTP on port 80, and everything
it serves is under `/<name>/`:

| Path | What |
|---|---|
| `/<name>/` | The app (single-page; unknown paths below it return `index.html`). |
| `/<name>/plugin.json` | The manifest, below. Sent with `Cache-Control: no-cache`. |
| `/<name>/inject.js` | Optional: the script the loader adds to Immich's pages. An IIFE, no imports. |
| `/<name>/<service path>` | Optional: the plugin's own backends, routed by the plugin container (see `services`). |

The loader proxies all of `/<name>/` to the plugin unchanged. It forwards `Host`,
`X-Forwarded-For`, `X-Forwarded-Proto`, the cookies, and WebSocket upgrades.

## The manifest (`plugin.json`)

```json
{
  "manifestVersion": 1,
  "apiVersion": 1,
  "name": "immich-raw",
  "title": "RAW editor",
  "version": "0.9.0",
  "inject": "inject.js",
  "immich": ["3.3", "3.4"],
  "services": [
    { "name": "culler", "path": "culler/", "health": "culler/api/v1/health", "optional": true }
  ],
  "shortcut": { "title": "RAW editor", "url": "" }
}
```

| Field | Rules |
|---|---|
| `manifestVersion` | `1`. The loader skips manifests with a version it doesn't know and says so on the status page. |
| `apiVersion` | The `registerPlugin` API version `inject.js` was built for. Required when `inject` is set. |
| `name` | `^[a-z0-9][a-z0-9-]{0,62}$`. It is also the URL path. `immich-plugins` and any of Immich's own top-level paths (`api`, `_app`, `photos`, `albums`, …) are refused. |
| `title` | Shown on the status page. |
| `version` | The plugin's own version, shown on the status page. |
| `inject` | Optional. Relative to `/<name>/`: no absolute or remote URLs, no `..`, no leading `/`. |
| `immich` | The Immich versions (major.minor) the plugin was tested with. If the running Immich isn't listed, the plugin still loads; the status page shows a warning. |
| `services` | Optional. Backends the plugin routes itself. `path` and `health` follow the same rules as `inject`. `health` must answer 2xx when the service works. `optional: true`: the plugin works without it; the service shows as "not running" instead of the plugin showing as broken. |
| `shortcut` | Optional. Added to the shortcuts of the installed Immich app (long press on the app icon). `url` is relative to `/<name>/`; `""` is the plugin's start page. |

`parseManifest` in `@immich-frontend-plugins/kit/manifest` checks all of this (`checkManifest` also says
what is wrong, for the status page); the loader uses the same functions. Paths containing `..`
or `%2e%2e` segments, backslashes, a scheme or a leading `/` are refused. The reserved names are
`RESERVED_NAMES` there (Immich's top-level paths, the same in 3.4 and 4.0).

## Rules for the injected script

`inject.js` runs inside Immich's pages, with the user's full Immich session. Keep it small.

- **Declare, don't patch.** Call `registerPlugin` (below). Don't add your own
  `MutationObserver`, history hooks or `fetch` wrappers: the loader runs one of each for all
  plugins.
- **No Immich SDK.** Use plain `fetch` with the session cookie (`@immich-frontend-plugins/kit/immich`), so
  Immich's pages stay fast.
- **Storage:** prefix localStorage and IndexedDB keys with the plugin name
  (`immich-video.handoff.…`).
- **Navigation:** open plugin pages with `openPluginPage` from the kit. When Immich runs as an
  installed app it stays in the app's window: a new tab would leave the app, and on iOS that
  also leaves its storage behind.
- **Failures stay yours.** A callback that throws or rejects hides only that button. The loader
  logs it under the plugin's name.

### `registerPlugin` (apiVersion 1)

`window.__immichPluginLoader.registerPlugin(...)`, wrapped by the kit as
`registerPlugin` from `@immich-frontend-plugins/kit/register`:

```ts
import { registerPlugin } from '@immich-frontend-plugins/kit/register';
import { openPluginPage } from '@immich-frontend-plugins/kit/pwa';
import { handoffPrefix, withHandoff } from '@immich-frontend-plugins/kit/handoff';

registerPlugin({
  name: 'immich-raw',
  apiVersion: 1,
  viewerButtons: [{
    id: 'edit',                         // unique among all the plugin's buttons; marker: data-immich-plugin="immich-raw:edit"
    label: 'Edit RAW',                  // aria-label; also the tooltip unless `title` is set
    title: 'Edit with immich-raw',      // optional tooltip
    icon: mdiIris,                      // 24×24 SVG path
    order: 10,                          // position among all plugins' viewer buttons (default 100)
    visible: (route) => isRawOrHasRaw(route.assetId),   // optional; boolean | Promise<boolean>
    href: (route) => editorUrl(route),  // string | Promise<string>; opened with openPluginPage
  }],
  selectionButtons: [{
    id: 'export',
    label: 'Export',
    icon: mdiExport,
    order: 10,
    visible: (ctx) => ctx.count >= 1,   // ctx: { page: 'timeline' | 'album:<id>' | 'person:<id>', count }
    onClick: (sel, ctx) =>
      openPluginPage(withHandoff('/immich-raw/', 'export', handoffPrefix('immich-raw'), sel), { newTab: ctx.newTab }),
    // sel: { ids, expected } — the full selection, read through Immich's download shortcut
    // ctx: { page, count, newTab } — newTab: the click had Shift, Ctrl or Cmd
  }],
});
```

- **Viewer buttons** go in the asset viewer's toolbar; `route` is
  `{ assetId, context }` from `parseViewerRoute`. `visible` and `href` results are cached per
  asset for as long as the page is open.
- **Selection buttons** go in the toolbar shown while assets are selected. `visible` results are
  cached per page and count while the selection lasts.
- Buttons are sorted by `order`, then plugin name, and go before Immich's own buttons. Each
  carries `data-immich-plugin="<name>:<id>"`.
- The loader keeps the buttons in place across Immich's re-renders and route changes, replaces
  them instead of duplicating them, and leaves out shared links, trash and the locked folder.
- Viewer buttons: Shift, Ctrl/Cmd or a middle click opens a new tab, except in the installed
  app. Selection buttons pass that wish on as `ctx.newTab`.
- When a plugin's own state changes what `visible` or `href` would answer, it calls
  `refreshPlugin(name)` (kit) / `window.__immichPluginLoader.refresh(name)`.
- A button with a bad `id`, `label`, `icon` or missing callback is skipped and logged; the
  plugin's other buttons still show. A second `registerPlugin` with the same name is ignored. A
  plugin whose `apiVersion` the loader doesn't support is refused and logged (and its manifest
  shows as `invalid` on the status page).

`window.__immichPluginLoader` is `{ apiVersion, origin, registerPlugin, refresh }`. Kit versions
on one page share it, so new members are only ever added as optional; anything else needs a new
`apiVersion`.

### Without the loader (transition)

While plugins still ship their standalone pass-through containers, their `inject.js` checks for
`window.__immichPluginLoader`. If it is missing, it starts the copy of the loader runtime that
the kit bundles (`@immich-frontend-plugins/kit/runtime`). If two runtimes start on one page, the second
one registers with the first and does nothing else. `registerPlugin` from the kit does all of
this.

## Handing a selection to a plugin page

Immich keeps only the thumbnails on screen in the page. The loader reads the full selection
through Immich's download shortcut (one shared `fetch` wrapper,
`window.__immichPluginsSelection`) before calling `onClick`. `withHandoff(base, param, prefix, sel)`
(or `writeHandoff()`) stores the ids under a one-off key with the plugin's prefix (default
`<name>.handoff.`, `handoffPrefix(name)`); the plugin page receives `?<param>=<key>` and calls
`takeHandoff()`. Handoffs expire after 24 hours.

## Plugin pages

- Set `<meta name="theme-color">` (the installed app's title bar while the page is open) and
  `viewport-fit=cover`, and keep content inside `env(safe-area-inset-*)`.
- A "back to Immich" action goes to a same-origin path only (`isSafeReturnPath`).
- Pages work on plain HTTP as far as the browser allows; say on the page what HTTPS would add.

## Services (server-side parts)

Server code runs in the plugin's own containers, never in the loader. The plugin container
routes `/<name>/<service path>` to its backend, as immich-raw's nginx already does for
`/immich-raw/culler/`. Backends authenticate requests by passing the user's Immich cookie on to
Immich (see immich-raw's `services/culler/src/culler/auth.py`). The loader only checks `health`
every 60 s and shows the result; the kit's `serviceAvailable(plugin, service)` asks the
loader's `plugins.json` so buttons can hide when an optional service is down. It answers `null`
without a loader (standalone): the plugin checks the service itself then.

## Data in Immich

Plugins keep their state in **asset metadata**, under keys prefixed with the plugin name:
`immich-video.project`, `immich-video.render`, and `raw-editor.*` for immich-raw (older than
this rule; kept). Metadata values must be JSON objects.

## What the loader serves

| Path | What |
|---|---|
| `/immich-plugins/loader.js` | The one script added to Immich's pages. |
| `/immich-plugins/plugins.json` | The installed plugins: manifest, status (`ok`, `unreachable`, `invalid`), services' health, version warnings. |
| `/immich-plugins/` | The status and install-help page (also **Plugins** in Immich's account menu). |
| `/manifest.json` | Immich's web app manifest with each `ok` plugin's `shortcut` added after Immich's own shortcuts. Everything else is as Immich sends it. |
| `/immich-plugins/immich-plugins.user.js` | The userscript, for proxies that can't edit Immich's HTML. |
