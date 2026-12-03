# Plan

Written 2026-11-30, before any code. The decisions below are made; the phases are the order to
build in. Tick boxes as you go and keep `CONTINUE.md` current.

## Why this repo exists

immich-raw and immich-video each ship their own copy of the same plumbing:

| Piece | immich-raw (`/projects/immich-raw`) | immich-video (`/projects/immich-video`) |
|---|---|---|
| Front container: nginx serves `/<name>/`, passes the rest to Immich, adds a `<script>` with `sub_filter` | `deploy/nginx.conf.template`, `deploy/Dockerfile` | `deploy/nginx.conf.template`, `deploy/Dockerfile` (almost the same file) |
| Inject helpers: routes, `isInstalledApp`, handoff, selection, `iconButton`, page watcher | `packages/inject/src/` (`main.ts`, `routes.ts`, `handoff.ts`, `selection.ts`, `selectors.ts`) | `packages/kit/src/` (`@immich-frontend-plugins/kit`, copied from raw and generalised) and `packages/inject/src/main.ts` |
| Plugin contract | — | `docs/plugin-contract.md` (moved here as `docs/plugin-contract.md`, extended) |
| HTTPS: Caddy + DuckDNS DNS-01 for a LAN name | `deploy/https/` (`Caddyfile`, `Dockerfile`, `README.md`) | — |
| Userscript fallback | `packages/inject/vite.config.ts` | — |
| Installed app (PWA) | uses Immich's own; `isInstalledApp` keeps pages in the app window; `docs/mobile.md` "In Immich's app" | the same |

Problems with that:
- To run both, users chain the containers (video → raw → Immich). Never tested.
- The two `selection.ts` have drifted (about 100 lines of diff).
- Each plugin wraps `window.fetch` and runs its own `MutationObserver` + history hooks over
  Immich's DOM.
- HTTPS and installing as an app are documented only in immich-raw.

## Decisions

1. **Names.** Repo `immich-plugins`. Kit `@immich-frontend-plugins/kit` (renamed from
   `@immich-plugins/kit` on 2026-11-30, before anything was published; the npm name only, the
   rest keeps `immich-plugins`). Host image `ghcr.io/lorinmuehlebach/immich-plugin-loader`, HTTPS image
   `ghcr.io/lorinmuehlebach/immich-plugin-loader-https`. The loader's own URL path is
   `/immich-plugins/`.
2. **Kit distribution: npm**, public, semver; plugins depend on a range. (Needs the
   `immich-frontend-plugins` npm organisation; ask before publishing.) Published from a compiled
   copy (`scripts/build-kit-package.mjs`); in this repo and through `file:` links the kit is used
   as TypeScript source.
3. **The loader owns the DOM observer.** One `MutationObserver`, one set of history hooks, one
   `fetch` wrapper for all plugins. Plugins declare buttons with `registerPlugin`
   (`docs/plugin-contract.md`).
4. **Plugins install as containers:** a compose service plus an entry in `PLUGINS`. No installing
   from a web page (an admin session could otherwise put scripts into every user's pages).
5. **Server-side code runs only in plugin containers,** declared in `plugin.json` `services`. The
   loader proxies and health-checks them; it never runs plugin code.
6. **HTTPS: DuckDNS and Cloudflare DNS-01 only.** No local CA / `tls internal`. Bring-your-own
   reverse proxy is documented, not shipped.
7. **PWA: extend Immich's app, don't make a second one.** No service worker of our own.
8. **Not in v1, and not to be researched yet:** server hooks inside the loader (WASM), comparing
   with Immich's own server-side plugin/workflow work, `release:` static plugins downloaded by the
   loader.

## Repo layout (target)

```
packages/kit/          @immich-frontend-plugins/kit
  src/routes.ts        parseViewerRoute, pageContext, isExcludedPath, isSafeReturnPath, withParams
  src/dom.ts           all Immich selectors (with versions), iconButton, linkTo, removeMarked
  src/selection.ts     selectionBar, selectedCount, installDownloadCatcher (shared), selectedIds
  src/handoff.ts       writeHandoff / takeHandoff (prefix per plugin), expiry
  src/immich.ts        getJson, getAsset, getAssetMetadataValue, memoize
  src/manifest.ts      parseManifest (v1 incl. apiVersion, services, shortcut), injectUrl
  src/pwa.ts           isInstalledApp, openPluginPage
  src/register.ts      registerPlugin types + wrapper around window.__immichPluginLoader
  src/runtime.ts       the loader runtime (observer, buttons, selection) — used by loader.js
                       and bundled into plugins for standalone mode
  src/services.ts      serviceAvailable(name)
packages/loader/       builds loader.js (IIFE) from kit/runtime + plugins.json fetch,
                       immich-plugins.user.js, and the container's entrypoint.mjs (src/host/)
apps/status/           /immich-plugins/: status and install help
deploy/host/           Dockerfile, nginx.conf.template, entrypoint (PLUGINS → nginx + plugins.json)
deploy/https/          Caddy with DuckDNS + Cloudflare, Caddyfile per provider, README
deploy/compose.example.yml
deploy/snippets/       nginx and Caddy snippets for your own proxy
e2e/                   Immich + stub plugins + headless checks
```

Stack as in the sibling repos: npm workspaces, TypeScript 6, Vite 8, Vitest 5, Svelte 5 for
`apps/status`, Node ≥ 22. Copy versions from `/projects/immich-video/package.json`.

## Phase 1: the kit

- [x] Root `package.json` (workspaces `apps/*`, `packages/*`; scripts `test`, `check`, `build`),
      `tsconfig.json`, `vitest.config.ts` like immich-video's.
- [x] Copy `/projects/immich-video/packages/kit` with its tests.
- [x] Merge in what immich-raw has that the kit lacks or does newer: compare
      `/projects/immich-raw/packages/inject/src/{selection,handoff,routes,selectors}.ts` and the
      button code in `main.ts` (`iconButton`, `handOffSelection`, `selectionButton`, `linkTo`,
      `install`). Keep RAW-specific code out (`raw.ts`, `stack.ts`, `culler.ts`, the editor URL
      builders stay in immich-raw).
- [x] One `fetch` wrapper per page under `window.__immichPluginsSelection`; a second install is
      a no-op.
- [x] `manifest.ts`: add `apiVersion`, `services`, `shortcut`, reserved names; tests for every
      rule in the contract.
- [x] `pwa.ts`: move `isInstalledApp` from `routes.ts`, add `openPluginPage(url, { newTab })`.
- [x] `runtime.ts` + `register.ts`: the `registerPlugin` API from the contract.
  - One observer (`MutationObserver` on `document.body`, work batched in
    `requestAnimationFrame`), history hooks (`pushState`, `replaceState`, `popstate`, Navigation
    API when present).
  - Viewer buttons sorted by `order`, then plugin name; marker
    `data-immich-plugin="<name>:<id>"`; replaced, never duplicated.
  - `visible`/`href` cached per asset; errors hide only that button and log
    `[immich-plugins] <name>:<id>`.
  - Excluded paths (shared links, trash, locked) get no buttons.
  - Second runtime on a page registers into the first (`window.__immichPluginLoader`).
  - Unit tests with happy-dom or jsdom against small HTML fixtures of Immich's toolbars (take
    the markup from Immich 3.4).
- [x] Done when: `npm test`, `npm run check` pass; the kit has no imports outside itself
      (`scripts/check-kit-imports.mjs`, part of `npm run check`).

## Phase 2: the host container and loader.js

- [x] `packages/loader`: Vite library build of `loader.js` (IIFE): fetch
      `/immich-plugins/plugins.json`, start the runtime, add a `<script>` per `ok` plugin's
      `inject.js`, each isolated (one failing script doesn't stop the rest). Also build
      `immich-plugins.user.js` (header like immich-raw's userscript; `@match` edited by the user).
- [x] `deploy/host/nginx.conf.template`: start from immich-video's
      `deploy/nginx.conf.template`. Keep exactly: Docker DNS resolver, `$immich_accept_encoding`
      map (HTML uncompressed for `sub_filter`, `/_app/` and `/api/` keep compression), WebSocket
      map, kept `X-Forwarded-Proto`, 50000M body, `proxy_request_buffering off`, 600 s
      timeouts, gzip. Inject only `<script defer src="/immich-plugins/loader.js"></script>`.
- [x] `deploy/host/entrypoint` (Node script, run before nginx). The source is
      `packages/loader/src/host/` (type-checked, unit-tested, uses the kit's `checkManifest`), bundled
      to one `entrypoint.mjs`; it starts nginx itself and stays PID 1:
  - parse `PLUGINS` (`name=url,…`); refuse bad names; write one `location /<name>/` per plugin
    to an include file;
  - fetch each `/<name>/plugin.json`, validate with the kit's `parseManifest`, check `services`
    health, read Immich's version (`/api/server/version`), write
    `/immich-plugins/plugins.json`;
  - repeat every 60 s (plugins started later appear without restarting the loader);
  - the location blocks don't depend on the manifest, so a plugin that is down still gets
    routed and answers once it's up.
- [x] `deploy/host/Dockerfile`: build stage (node:22-alpine, `npm ci && npm run build`), final
      stage nginx:1.29-alpine with Node for the entrypoint (or a static Node binary); healthcheck
      on `/immich-plugins/plugins.json`.
- [x] `deploy/compose.example.yml` and `deploy/snippets/` (nginx, Caddy with `replace-response`).
- [x] `e2e/`: compose with Immich 3.4 (copy from `/projects/immich-raw/e2e/docker-compose.immich.yml`
      and `deploy/demo/compose.yml` for the seeding), the loader, and stub plugins in
      `e2e/stubs/` (one valid with a viewer and a selection button, one whose `visible` throws,
      one with an optional service that is down). Headless Chromium (Playwright, as the sibling
      repos use) checks:
  - both valid buttons appear in the viewer and the selection bar, in `order`;
  - the throwing button is missing, the others are there;
  - `plugins.json` statuses; a plugin started after the loader shows up within 70 s;
  - an upload of a 100 MB file and Immich's WebSocket still work through the loader.
- [x] Done when: e2e passes; `nginx -t` passes on the generated config.

## Phase 3: move immich-raw and immich-video onto the loader

Work in each sibling repo on a branch; follow each repo's `CLAUDE.md`. Step by step:
[migration.md](migration.md).

- [x] Publish kit 0.1 (decision 2): `@immich-frontend-plugins/kit` 0.1.0 on npm (2026-11-30,
      with provenance); both plugins depend on `^0.1.0` and their own images build.
- [x] immich-video (branch `feature/plugin-loader`, worktree `/projects/immich-video-loader`): depend on the kit, delete `packages/kit`, rewrite `packages/inject/src/main.ts`
      as a `registerPlugin` call, `plugin.json` with `apiVersion`, replace its
      `docs/plugin-contract.md` with a link here.
- [x] immich-raw (branch `feature/plugin-loader` from `feature/cull-review`, worktree
      `/projects/immich-raw-loader`): add `plugin.json` (with the culler as an optional service and a shortcut),
      rewrite `packages/inject/src/main.ts` as a `registerPlugin` call (RAW detection, stack and
      culler lookups become `visible` callbacks), use the kit's handoff/selection/routes, drop
      its userscript build. No rendering change: no `RECIPE_VERSION` bump.
- [x] Both keep their standalone pass-through (`IMMICH_URL`, `2283:80`) for one or two releases;
      their `inject.js` starts the bundled runtime when no loader is there. (Covered by the kit's
      unit tests; not yet checked end to end with the real images in standalone mode.)
- [ ] Both: plugin pages set `theme-color`, `viewport-fit=cover`, safe-area insets. immich-video
      already does; immich-raw has `theme-color` but not `viewport-fit=cover` (needs its layout
      checked on a phone, so left for phase 4).
- [x] e2e here gets a profile with the real immich-raw and immich-video images (`npm run e2e -- --real`): both sets of
      buttons, editors open, Back to Immich works.

## Phase 4: installing as an app (PWA)

- [x] Find Immich 3.4's manifest (path, `scope`, `start_url`, icons) and its iOS meta tags.
      Found: `/manifest.json` (static, linked from `routes/+layout.svelte`), no `scope` (so `/`),
      `start_url: /`, `display: standalone`, two maskable icons, its own shortcuts (Photos,
      Albums, Map); `app.html` has `apple-touch-icon` but none of the `apple-mobile-web-app-*` tags.
- [x] The loader rewrites the manifest response: add `shortcuts` from plugins' `shortcut`
      fields; leave everything else as Immich sends it. Plugin paths are inside `scope: /`, so
      plugin pages stay in the app window — check this. (Done by the entrypoint every 60 s into a
      file nginx serves; the scope follows from the manifest, the in-app check is by hand below.)
- [x] Inject the iOS tags Immich lacks (`apple-mobile-web-app-capable`, `apple-touch-icon`,
      `apple-mobile-web-app-status-bar-style`) with the same `sub_filter` that adds
      `loader.js`.
- [x] `apps/status` at `/immich-plugins/`: secure context yes/no, running as the installed app
      yes/no, each plugin (version, status, Immich-version warning, services), and install help
      for the detected platform: an Install button from `beforeinstallprompt` in Chrome/Edge,
      step-by-step for iOS Safari and Android. A link to it in Immich's user menu (a kit
      selector, with versions).
- [x] No service worker of ours over Immich's pages.
- [x] Docs: `docs/install-as-app.md` (from immich-raw's `docs/mobile.md` "In Immich's app",
      written for all plugins).
- [ ] Check by hand: Android Chrome, iOS Safari (Add to Home Screen), desktop Chrome/Edge;
      plugin page opens inside the app, back returns to Immich, shortcut works. (Needs HTTPS on
      the devices, so after phase 5, or on an existing HTTPS setup.)

## Phase 5: HTTPS

- [x] Move `/projects/immich-raw/deploy/https/` to `deploy/https/`. (Copied and adapted; immich-raw's
      guide, on its `feature/plugin-loader` branch, points loader users here.)
- [x] One image with both `caddy-dns/duckdns` and `caddy-dns/cloudflare` (xcaddy). Caddy 2.11.9,
      duckdns v0.5.0, cloudflare v0.2.4; the build runs `caddy validate` on both Caddyfiles.
- [x] `https.env`: `HTTPS_HOST`, `DNS_PROVIDER` (`duckdns` | `cloudflare`), `DUCKDNS_TOKEN` or
      `CLOUDFLARE_API_TOKEN`, `UPSTREAM` (default `immich-plugin-loader:80`). The entrypoint
      picks the provider's `tls { dns … }` and stops with a clear message when something is
      missing or unknown. (Without `DNS_PROVIDER` the token that is set decides, so immich-raw's
      `https.env` works unchanged.)
- [x] README: the DuckDNS guide as it is (LAN IP, no updater, DNS-rebind exception, port 443 or
      8443, `https-data` volume) plus a Cloudflare section (A record to the LAN IP, proxy off /
      grey cloud, token with Zone:DNS:Edit on that zone only). A "your own reverse proxy" section
      listing what it must keep: `X-Forwarded-Proto`, WebSockets, no upload limit.
- [ ] Publish the image (amd64, arm64). `.github/workflows/images.yml` does it on a `v*` tag (ask
      before tagging).
- [x] The status page explains what HTTPS adds and links here when not on a secure context.

## Phase 6: CI, docs, rollout

- [ ] GitHub Actions: test/check/build on pull requests; e2e; publish images to ghcr and the
      kit to npm on tags. Done: `ci.yml` (checks, e2e with `--https`), `images.yml` (both images
      on tags). Open: publishing the kit (needs its build and the npm name decided first).
- [x] Docs: install, add/update/remove a plugin, HTTPS, install as an app, writing a plugin.
- [x] immich-raw and immich-video docs point here for installation (on their
      `feature/plugin-loader` branches).
- [ ] Later: remove the standalone pass-through from both plugins.

## After the phases: a start page on `/` (2026-12-03, asked by the user)

A reverse proxy in front of Immich sent `/` to a start page of its own (`/home/`). That page has
no manifest, and the app's `start_url` (`/`) landed there, so Android offered no install from it.

- [x] `LANDING` on the loader: `page` (`index.html` from `/landing` at `/`, the directory's other
      files at `/immich-plugins/landing/`, reached by relative links through a `<base>` on `/`;
      the directory's own address redirects to `/`), a path or http(s) URL (`/` redirects, 302), or unset
      (`/` is Immich's). The page gets Immich's manifest link and the Home Screen tags (not
      `loader.js`), so it is part of Immich's app (decision 7: still no second app). A bad value
      or a missing `index.html` is logged and `/` stays Immich's. No contract change: it is the
      loader's own path.
- [x] Unit tests, `nginx -t` for each mode in the image build, e2e (page and `--real` redirect).
- [ ] Release the loader and move an existing start page into the loader (ask first).

## Proposed, not decided: knowing what a plugin runs

Written 2026-11-30 after the security discussion. Nothing here is built or agreed yet; decide
before starting, and keep decision 4 (no installing from a web page).

**What it can and can't do.** Plugin code runs inside Immich's pages with the user's session, so
installing a plugin means trusting its author with the library. A scan can't prove code is
harmless: whether uploading photos to a host is a backup or a theft depends on who owns the
host, and code can build URLs or fetch code at runtime. A CSP can block requests to undeclared
hosts, but not a top-level navigation (`location.href = …`): `navigate-to` was dropped from the
spec, and code in the same page can undo any JavaScript guard. Making that watertight needs
plugins in sandboxed iframes (see "Later" below). What this proposal gives is: **you know what
you are running, it can't change unnoticed, and suspicious code is pointed out.**

### 1. Pinning: the code that runs is the code that was checked

- [ ] Docs and `deploy/compose.example.yml`: pin plugin images by digest (`image: …@sha256:…`),
      not `:latest`; say how to update (pull, read the changelog, change the digest).
- [ ] The loader records a sha384 of each plugin's `plugin.json` and `inject.js` the first time
      it sees them (trust on first use), in a state file on a volume (`/data/trusted.json`; the
      loader has no state today).
- [ ] A changed hash marks the plugin `changed` in `plugins.json`: its `inject.js` is not loaded
      until the change is approved. The status page shows old and new version and the hashes.
- [ ] `loader.js` adds `integrity="sha384-…"` (Subresource Integrity) to each plugin's
      `<script>`, from the recorded hash, so the browser refuses a file that differs from what
      the loader checked. The `sub_filter` tag for `loader.js` gets its own `integrity` too.
- [ ] No contract change: hashes come from the loader, not from `plugin.json` (a hash the plugin
      serves itself proves nothing).
- Open: **where an update is approved.** Options: an env var (`TRUST=raw@sha384-…`), a command
  (`docker exec immich-plugin-loader approve raw`), or a button on the status page for Immich
  admins. A button only accepts what an installed container already serves, so it is not
  "installing from a web page", but it does give an admin session a say over every user's pages.
  Recommendation: command first, button later if wanted.
- Covers only `inject.js`, which runs in Immich's pages. Plugin pages under `/<name>/` (the
  editors) aren't hashed: too many files, and they change with every build. Image digests cover
  them.

### 2. Declared hosts and a report-only CSP

- [ ] Contract: optional `permissions.connect` (list of origins) in `plugin.json`, with a
      `manifestVersion` bump; older manifests keep working and count as "declares nothing".
- [ ] The loader sends `Content-Security-Policy-Report-Only` on Immich's HTML, built from Immich's
      own needs plus all plugins' `connect` lists, with a report endpoint under
      `/immich-plugins/`. Reports show on the status page. One policy per page, so it can't tell
      which plugin made a request; the report's `source-file` usually can.
- [ ] Navigation tripwire in the runtime: a Navigation API `navigate` listener that reports
      cross-origin navigations (report, don't block; a plugin can get around it).
- [ ] e2e: Immich 3.4 under the policy has no reports; a stub that calls an undeclared host does.
- Enforcing (not report-only) only after it has run quietly against real Immich versions.

### 3. A check that points out suspicious code

- [ ] `immich-plugins check <url>` (a CLI in `packages/loader`, also run by the loader on first
      sight and on a changed hash), result on the status page as warnings, never pass/fail:
  - hosts mentioned in `inject.js` and the plugin's page bundles vs. `permissions.connect`;
  - `eval`, `new Function`, `import()` of non-relative URLs, injected `<script>` tags;
  - signs of obfuscation (long base64/hex strings, packed code);
  - `document.cookie`, key listeners on `document`;
  - Immich API calls that delete or change accounts (`DELETE /api/assets`, `/api/api-keys`,
    `/api/users`, `/api/admin`).
- [ ] "Writing a plugin" docs: run OSV-Scanner / `npm audit` and Trivy in CI, sign images with
      cosign and publish GitHub build attestations, so users can `cosign verify` an image and see
      which commit it was built from.

### Later: real isolation (contract v2)

Plugin pages and code in sandboxed iframes (`CSP: sandbox allow-scripts`, no same-origin, no top
navigation, no popups), Immich's page with `frame-src 'self'`, a `connect-src` per plugin, and
Immich data only through a `postMessage` API in the kit that checks declared permissions
(`assets:read`, `assets:write`, …). Buttons become data, `inject.js` goes away. Costs: every
Immich call in immich-raw and immich-video moves to that API, opaque origins have no
`localStorage`/IndexedDB, and in-page UI gets awkward. Same-origin plugins would stay as a legacy
mode the user enables per plugin. This reverses decision 3's "plugins run in Immich's pages" and
the contract's "same address, same session": decide separately.
