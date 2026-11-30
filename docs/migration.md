# Moving immich-raw and immich-video onto the loader

Written 2026-11-30, for phase 3 of [plan.md](plan.md). It lists what changes in each plugin repo
so the plugin runs behind `immich-plugin-loader` and keeps working on its own during the
transition. Do the work on a branch in each repo and follow that repo's `CLAUDE.md`.

The contract both plugins move to is [plugin-contract.md](plugin-contract.md) (manifest v1,
`registerPlugin` apiVersion 1). The loader's end-to-end checks ([../e2e/](../e2e/)) show what
it already does against Immich 3.4.

## Before you start

1. **Publish kit 0.1** (decision 2 in the plan; ask first). The plugins' Docker builds copy only
   their own repository, so `file:../immich-plugins/packages/kit` works on this machine but not
   in their images. npm also can't install a package from a subfolder of a git repository.
   - The package is `@immich-frontend-plugins/kit` (decided 2026-11-30; needs the
     `immich-frontend-plugins` npm organisation). `npm run kit:package` builds and checks it
     (compiled JS + `.d.ts` in `build/kit-package/`); `.github/workflows/kit.yml` publishes it on
     a `kit-v0.1.0` tag (needs the `NPM_TOKEN` secret).
   - Both plugin branches already import `@immich-frontend-plugins/kit/...` through the `file:`
     link; once it is on npm, replace the link with `"^0.1.0"` and run `npm install`.
2. Make this repository public, and put immich-video on GitHub (`gh` can't find
   `LorinMuehlebach/immich-video` yet), so the plugins' docs can link here.
3. Pick the button `order`s together, so the two plugins' buttons sit in a sensible order:

   | Toolbar | Button | `order` |
   |---|---|---|
   | Viewer | immich-raw `edit-raw` / `edit` | 10 |
   | Viewer | immich-raw `stack` | 11 |
   | Viewer | immich-video `edit` | 20 |
   | Selection | immich-raw `export` | 10 |
   | Selection | immich-raw `auto-stack` | 11 |
   | Selection | immich-raw `geotag` | 12 |
   | Selection | immich-raw `review` | 13 |
   | Selection | immich-video `make` | 20 |

   This keeps immich-raw's current order (Export, Auto-stack, Geotag, Review; Edit before
   Compare stack).

## What changes for users

Say these in each plugin's release notes:

- **Clicking a selection button opens the plugin page in the same tab;** Shift, Ctrl or Cmd
  opens a new tab. Today both plugins open a new tab by default and the same tab with Shift.
  The contract makes all buttons behave the same way (viewer buttons already did). The
  installed app still always stays in its own window.
- **New install:** the loader takes port 2283, and each plugin becomes a service with no port of
  its own plus an entry in `PLUGINS` ([deploy/compose.example.yml](../deploy/compose.example.yml)).
  Running both plugins no longer means chaining their containers.
- **The standalone setup keeps working** for one or two releases: same image, `IMMICH_URL`,
  `2283:80`. Its `inject.js` starts the runtime bundled with the kit when no loader is on the
  page.
- **immich-raw's userscript goes away.** Its replacement is the loader's
  `/immich-plugins/immich-plugins.user.js`, which needs the loader (it reads `plugins.json`).
  Users who run only their own proxy plus the userscript have to add the loader, or keep the
  old immich-raw release.
- **The marker attributes change:** `data-raw-editor-*` and `data-immich-video-*` become
  `data-immich-plugin="<name>:<id>"`. This matters for anyone with custom CSS or scripts that
  look for them.

## Both plugins

### `inject.js` becomes one `registerPlugin` call

Delete everything that watches the page. The runtime does it for every plugin. That means the
`install()` guard and its window flag, `watchPage` or the hand-rolled `MutationObserver` + history
hooks, `installDownloadCatcher()`, `removeMarked`/`removeButtons`, the `generation` counters,
`iconButton`/`linkTo`, and the placement code (`prepend`, `.after`, `.ms-auto` lookups).

What remains is the plugin's own knowledge, written as callbacks:

```ts
import { registerPlugin } from '@immich-frontend-plugins/kit/register';
import { openPluginPage } from '@immich-frontend-plugins/kit/pwa';
import { withHandoff } from '@immich-frontend-plugins/kit/handoff';

registerPlugin({
  name: 'immich-video',
  apiVersion: 1,
  viewerButtons: [/* { id, label, title?, icon, order, visible?, href } */],
  selectionButtons: [/* { id, label, title?, icon, order, visible?, onClick } */],
});
```

- `visible(route)` and `href(route)` are cached per asset by the runtime. A plugin-side
  `memoize` is only needed when two callbacks share one lookup (as below).
- `onClick(sel, ctx)` gets the full selection. The runtime reads it through Immich's download
  shortcut when some selected assets are off screen, so `selectedIds`/`captureSelectedIds` go
  away too. Open the page with
  `openPluginPage(withHandoff(base, param, prefix, sel), { newTab: ctx.newTab })`.
- Button ids must be unique among all of a plugin's buttons, viewer and selection together.
  The runtime skips a duplicate and logs it.
- A callback that throws hides only its own button and is logged as
  `[immich-plugins] <name>:<id>`. No try/catch is needed around lookups to keep the other
  buttons alive.
- If the plugin's own state changes (for example the culler appears), call
  `refreshPlugin(name)`.

The bundled `inject.js` grows by the runtime (about 10 kB, 4 kB gzipped). It stays an IIFE with
no imports.

### `plugin.json`

Both editors' `vite.config.ts` already write the manifest. Add `apiVersion: 1` (required with
`inject`), plus `services` and `shortcut` where they apply. The loader refuses a manifest with
`inject` but no `apiVersion`, and shows it as `invalid` on `/immich-plugins/`. To check a
manifest, run it through `checkManifest` from `@immich-frontend-plugins/kit/manifest`; it gives the same
answer as the loader.

### Kit API that moved or changed (0.1 compared with immich-video's copy)

| Was | Now |
|---|---|
| `isInstalledApp` in `kit/routes` | `kit/pwa` |
| `watchPage`, `linkTo`, `iconButton`, `removeMarked` in `kit/dom` | still there, but plugins don't need them: `registerPlugin` |
| `SELECTION_BAR_SELECTOR`, `SELECTED_THUMB_SELECTOR` in `kit/selection` | `kit/dom` (every Immich selector is there now) |
| `writeHandoff(storage, prefix, handoff)` | unchanged; `withHandoff(base, param, prefix, sel)` does it in one call |
| `parseManifest` without `apiVersion`/`services`/`shortcut` | checks all of them; `checkManifest` says why one is refused |
| — | `openPluginPage(url, { newTab })`, `serviceAvailable(plugin, service)`, `handoffPrefix(name)` |

### Plugin pages

The contract asks for `<meta name="theme-color">`, `viewport-fit=cover` and content kept inside
`env(safe-area-inset-*)`. Check both editors' `index.html` and their top bars. This is phase 3's
"plugin pages" item and matters once phase 4 makes Immich installable with plugins inside it.

### Standalone pass-through

Keep `deploy/Dockerfile` and `deploy/nginx.conf.template` as they are (the `sub_filter` that adds
`/<name>/inject.js`, `IMMICH_URL`). Behind the loader, only `/<name>/` reaches the plugin
container, so the pass-through is simply unused. If someone chains the old way and the page gets
both `loader.js` and the plugin's own `inject.js`, the second registration is ignored with a
warning. Nothing breaks.

Add a comment at the top of the template saying that the pass-through is for the transition and
will be removed (plan, phase 6).

## immich-video

1. **Dependencies.** Delete `packages/kit/`. Depend on the published kit in
   `packages/inject/package.json` and `apps/editor/package.json` (the editor imports
   `kit/handoff` and `kit/routes`). Run `npm install` to refresh `package-lock.json`.
2. **`packages/inject/src/main.ts`** becomes:

   ```ts
   const target = memoize(async (id: string) => {
     const asset = await getAsset(id);
     return editTarget(asset, asset?.type === 'VIDEO' ? await getAssetMetadataValue(id, RENDER_KEY) : null);
   });

   registerPlugin({
     name: 'immich-video',
     apiVersion: 1,
     viewerButtons: [{
       id: 'edit', label: 'Edit video', icon: mdiMovieEditOutline, order: 20,
       visible: async (route) => !!(await target(route.assetId)),
       href: async (route) => {
         const t = (await target(route.assetId))!;
         const ret = location.pathname + location.search;
         return withParams(EDITOR_BASE, { asset: t.anchorId, return: isSafeReturnPath(ret) ? ret : null });
       },
     }],
     selectionButtons: [{
       id: 'make', label: 'Make a video', order: 20, icon: mdiMovieOpenPlusOutline,
       title: 'Make a video with immich-video from the selected videos and photos',
       onClick: (sel, ctx) => openPluginPage(withHandoff(EDITOR_BASE, 'new', HANDOFF_PREFIX, sel), { newTab: ctx.newTab }),
     }],
   });
   ```

   `HANDOFF_PREFIX` (`immich-video.handoff.`) is already `handoffPrefix('immich-video')`, and
   the editor's `takeHandoff` side doesn't change. `withHandoff` records the same `context`,
   `expected` and `returnPath` that `makeVideo` did.
3. **Manifest** (`apps/editor/vite.config.ts`): add `apiVersion: 1`. No services. Add a shortcut
   if you want one: `{ "title": "Video editor", "url": "" }`.
4. **Docs.** Replace `docs/plugin-contract.md` with a short page linking to this repo's
   `docs/plugin-contract.md`. Update the "Setup B: next to immich-raw" part of
   `deploy/compose.example.yml` to point at the loader instead of chaining.
5. **Tests.** Any unit tests on the old `main.ts` placement logic go away; the runtime's tests
   cover that here. Keep the `editTarget` tests. Run `npm test`, `npm run check` and
   `npm run build`.

## immich-raw

Read its `CLAUDE.md` first. **Nothing here changes how edits render: no `RECIPE_VERSION` bump.**

1. **Dependencies.** Depend on the published kit in `packages/inject` and `apps/editor`.
2. **Use the kit instead of the local copies:**
   - `selection.ts`, `selectors.ts`: delete; the runtime and `kit/dom` cover them.
   - `routes.ts`: keep only the editor URL builders (`editorUrl`, `stackPageUrl`). Take
     `parseViewerRoute`, `pageContext`, `isExcludedPath`, `isSafeReturnPath` from
     `kit/routes` and `isInstalledApp` from `kit/pwa`. The rules are the same; the kit's tests
     include immich-raw's cases.
   - `handoff.ts`: keep `HANDOFF_PREFIX = 'immich-raw.export.'` (the editor and stored handoffs
     use it; it is older than the `<name>.handoff.` default) and the page URL builders if the
     editor still uses them. Take `parseHandoff`, `staleHandoffKeys` and `newHandoffKey` from
     `kit/handoff`. Note that the kit's `staleHandoffKeys(prefix, entries, now)` takes the
     prefix as an argument.
   - Keep `raw.ts`, `stack.ts` and `culler.ts`: they are RAW-specific.
3. **`packages/inject/src/main.ts`** becomes one `registerPlugin` call:
   - **Edit button.** The label depends on the asset ("Edit RAW" for a RAW, "Edit" with a
     warning tooltip otherwise), but a button's label is fixed. Register two buttons with
     opposite `visible`, both on the same memoized `createEditTargetResolver()`:
     - `edit-raw`: `visible: t?.isRaw`;
     - `edit`: `visible: t && !t.isRaw`, with the "isn't a RAW" `title`.

     Both use `href: editorUrl(EDITOR_BASE, t.sourceId, route.context, location.pathname + location.search, t.copyId)`.
   - **Compare stack** (`stack`): `visible` from `createCullerStackResolver(...)`, `href` from
     `stackPageUrl`.
   - **Selection buttons:** `export`, `geotag` and `review` with no `visible`. `auto-stack` with
     `visible: async (ctx) => ctx.count >= 2 && (await cullerCheck())`. Each `onClick` is
     `openPluginPage(withHandoff(EDITOR_BASE, '<export|cull|geotag|review>', HANDOFF_PREFIX, sel), { newTab: ctx.newTab })`.
   - **Culler visibility.** Keep `createCullerCheck` (`/me`). The loader's health check only
     says the culler runs, not that it serves this user's library. `serviceAvailable('immich-raw',
     'culler')` can short-circuit it (`false` → no request), but it can't replace it. Its 5-minute
     TTL and the runtime's per-count cache together give roughly today's behaviour. Call
     `refreshPlugin('immich-raw')` if a check result changes.
   - Drop `RAW_EDITOR_BASE` (the userscript's setting); `EDITOR_BASE` is `/immich-raw/`.
4. **Userscript.** Remove the `--mode userscript` build and `USERSCRIPT_HEADER` from
   `packages/inject/vite.config.ts`, and `immich-raw.user.js` from `apps/editor/vite.config.ts`'s
   emitted files. In the docs, point to the loader's userscript.
5. **Manifest.** immich-raw has none yet. Emit `plugin.json` from `apps/editor/vite.config.ts`
   the way immich-video does:

   ```json
   {
     "manifestVersion": 1, "apiVersion": 1, "name": "immich-raw", "title": "RAW editor",
     "version": "<package version>", "inject": "inject.js", "immich": ["3.3", "3.4"],
     "services": [{ "name": "culler", "path": "culler/", "health": "culler/api/v1/health", "optional": true }],
     "shortcut": { "title": "RAW editor", "url": "" }
   }
   ```

   `culler/api/v1/health` exists and needs no login (`services/culler/src/culler/api.py`), so the
   loader can check it. The container's nginx already serves `/immich-raw/*` with `no-cache`, and
   already routes `/immich-raw/culler/` to `CULLER_URL`, so the loader reaches the culler through
   the plugin container. No change there.
6. **e2e.** `e2e/export.mjs`, `cull.mjs`, `smoke.mjs` and `screenshots.mjs` look for
   `[data-raw-editor-*]`. Change them to `[data-immich-plugin="immich-raw:<id>"]`. Wherever a
   test clicks a selection button and waits for a new page (`context.waitForEvent('page')`),
   click with Shift or expect same-tab navigation instead (see "What changes for users").
7. **Docs.** `docs/installation.md`: the loader setup comes first, the standalone container as
   "until the next releases", and the userscript section points to the loader's.
   `docs/under-the-hood.md`: buttons come from `registerPlugin`.
8. Run `npm test`, `npm run check`, `npm run build`, and the render-versions probe that its
   `CLAUDE.md` requires (it must pass unchanged).

## Checking it here

After both branches build images, add the e2e profile from plan phase 3 to
[../e2e/compose.yml](../e2e/compose.yml). It should run the real immich-raw and immich-video
images behind the loader (`PLUGINS: immich-raw=http://immich-raw:80,immich-video=http://immich-video:80`)
and check:

- both sets of viewer and selection buttons, in the `order`s above;
- each editor opens from its button, and its "back to Immich" returns to the same page;
- `plugins.json`: both `ok`, and the culler shown as an optional service;
- each image on its own (standalone, `2283:80`) still shows its buttons, now through the bundled
  runtime.
