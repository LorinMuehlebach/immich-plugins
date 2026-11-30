# Writing a plugin

A plugin is a web app that runs on Immich's own address, under its own path, and adds buttons to
Immich's pages. The browser sends Immich's session cookie with every request, so the app uses the
user's Immich login and calls Immich's API directly. There is no separate account and no API key.
immich-raw (a RAW editor) and immich-video (a video editor) are the two examples to read.

The rules are in [plugin-contract.md](plugin-contract.md). This page walks through them.

## What you build

1. **A container** that answers HTTP on port 80 and serves everything under `/<name>/`:
   - your app (`/<name>/`, single-page: unknown paths below it return `index.html`);
   - `/<name>/plugin.json`, the manifest, with `Cache-Control: no-cache`;
   - `/<name>/inject.js`, the script that declares your buttons (optional);
   - your own backends under `/<name>/<path>`, routed by your container (optional).
2. **An entry in the loader's `PLUGINS`**, which users add: `<name>=http://<your-service>:80`.

The name is your URL path. It must match `^[a-z0-9][a-z0-9-]{0,62}$` and can't be one of Immich's
own paths (`api`, `photos`, `albums`, …) or `immich-plugins`.

## The manifest

```json
{
  "manifestVersion": 1,
  "apiVersion": 1,
  "name": "my-plugin",
  "title": "My plugin",
  "version": "1.0.0",
  "inject": "inject.js",
  "immich": ["3.4"],
  "services": [{ "name": "worker", "path": "worker/", "health": "worker/health", "optional": true }],
  "shortcut": { "title": "My plugin", "url": "" }
}
```

- `immich`: the Immich versions (major.minor) you tested with. Others still load, with a warning on
  the status page.
- `services`: backends your container routes. The loader checks `health` every minute and shows
  the result. With `optional: true` a service that's down shows as "not running" and the plugin
  still counts as working.
- `shortcut`: an entry in the installed app's shortcut menu (Android, and Chrome or Edge on
  computers).

`checkManifest` from `@immich-frontend-plugins/kit/manifest` checks a manifest exactly as the loader does,
and says what's wrong. Run it in your tests.

## The buttons: `inject.js`

`inject.js` runs inside Immich's pages with the user's full session. Keep it small, and declare
your buttons instead of changing Immich's page yourself:

```ts
import { withHandoff } from '@immich-frontend-plugins/kit/handoff';
import { getAsset, memoize } from '@immich-frontend-plugins/kit/immich';
import { openPluginPage } from '@immich-frontend-plugins/kit/pwa';
import { registerPlugin } from '@immich-frontend-plugins/kit/register';
import { withParams } from '@immich-frontend-plugins/kit/routes';
import { mdiStar, mdiStarBox } from '@mdi/js';

const asset = memoize((id: string) => getAsset(id));

registerPlugin({
  name: 'my-plugin',
  apiVersion: 1,
  viewerButtons: [
    {
      id: 'open',
      label: 'Open in My plugin',
      icon: mdiStar,
      order: 30,
      visible: async (route) => (await asset(route.assetId))?.type === 'IMAGE',
      href: (route) => withParams('/my-plugin/', { asset: route.assetId, return: location.pathname }),
    },
  ],
  selectionButtons: [
    {
      id: 'batch',
      label: 'My plugin batch',
      icon: mdiStarBox,
      order: 30,
      onClick: (sel, ctx) => openPluginPage(withHandoff('/my-plugin/', 'batch', 'my-plugin.handoff.', sel), { newTab: ctx.newTab }),
    },
  ],
});
```

- **Viewer buttons** go in the photo viewer's toolbar. `visible` and `href` are asked once per
  asset and cached while the page is open.
- **Selection buttons** go in the toolbar shown while assets are selected. `onClick` gets every
  selected id, also those Immich keeps off screen. On your page, `takeHandoff` reads them back.
- **`order`** places your buttons among all plugins' (lower first; default 100). immich-raw uses
  10–13 and immich-video 20.
- **Errors stay yours:** a callback that throws hides only that button, and the console logs it as
  `[immich-plugins] my-plugin:open`.
- Button ids must be unique among all your buttons.
- **No own `MutationObserver`, history hooks or `fetch` wrapper:** the loader runs one of each for
  every plugin. Don't pull in `@immich/sdk` either; plain `fetch` with the session cookie
  (`kit/immich`) keeps Immich's pages fast.
- If something your buttons depend on changes (a backend came up), call `refreshPlugin(name)`.

Build it as one IIFE without imports (Vite library mode, format `iife`). It bundles a copy of the
runtime, about 10 kB, so it also works without the loader: on a page with no loader it starts its
own runtime.

## Your pages

- Keep storage under your name: localStorage and IndexedDB keys start with `my-plugin.`, and asset
  metadata keys with `my-plugin.` too.
- Open your pages with `openPluginPage`. In the installed app it stays in the app's window; a new
  tab would leave the app, and on iOS also leave its storage behind.
- A "back to Immich" link goes to a same-origin path only (`isSafeReturnPath` from `kit/routes`).
- Set `<meta name="theme-color">` and `viewport-fit=cover`, and keep content inside
  `env(safe-area-inset-*)`. Your page then looks right in the installed app.
- Work on plain HTTP where the browser allows it, and say on the page what HTTPS would add.

## Backends

Server code runs in your own containers, never in the loader. Your container routes
`/<name>/<path>` to the backend (immich-raw's nginx sends `/immich-raw/culler/` to its culler). To
know who is asking, pass the user's Immich cookie on to Immich (`/api/users/me`) instead of keeping
your own sessions. List the backend in `services` so its health shows on the status page; the kit's
`serviceAvailable(plugin, service)` lets a button hide while it's down.

## Trying it

- **Unit tests:** the kit's functions take a `fetch` and plain objects, and the runtime can be
  tested with happy-dom. `packages/kit/src/runtime.test.ts` and the Immich 3.4 toolbar fixtures in
  `packages/kit/src/fixtures/` show how.
- **Against a real Immich:** this repository's e2e stack runs Immich 3.4 behind the loader
  (`npm run e2e -- --keep`, then http://127.0.0.1:8095, admin@example.com /
  immich-plugins-e2e). Add your container and an entry to `PLUGINS` in
  [e2e/compose.yml](../e2e/compose.yml), and `/immich-plugins/` shows what the loader thinks of it.
  The stub plugins in [e2e/stubs/](../e2e/stubs/) are complete minimal plugins.

## The kit

`@immich-frontend-plugins/kit` is the browser code shared by plugins and the loader:

| Module | What |
|---|---|
| `register` | `registerPlugin`, `refreshPlugin` and the button types |
| `pwa` | `openPluginPage`, `isInstalledApp` |
| `handoff` | `withHandoff`, `takeHandoff`, `parseHandoff`: selections handed to your page |
| `routes` | `parseViewerRoute`, `pageContext`, `isSafeReturnPath`, `withParams` |
| `immich` | `getAsset`, `getAssetMetadataValue`, `getJson`, `memoize` |
| `manifest` | `checkManifest`, `parseManifest` |
| `services` | `serviceAvailable` and the `plugins.json` types |
| `dom` | Immich's selectors (with the versions they were checked against) and `iconButton` |

It isn't on npm yet. Until it is, immich-raw and immich-video link it from a checkout of this
repository next to theirs (`"@immich-frontend-plugins/kit": "file:../../../immich-plugins/packages/kit"`).
