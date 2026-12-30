# Continue here

Handoff notes for the next session. Trim this file as the open points get done.

## Where things stand (2026-12-03)

All six phases of `docs/plan.md` are built; what is left needs a decision, a device or a push.

- **Here** (`main`, pushed; repository public): the kit, `loader.js`, the
  loader image, the status page and menu entry, the manifest shortcuts and iOS tags, the HTTPS
  image, CI workflows, docs (installation, HTTPS, install as an app, writing a plugin, migration).
- **Checks:** `npm test` (151), `npm run check`, `npm run build`, `npm run kit:package`; `npm run e2e -- --https`
  43/43; `npm run e2e -- --real` 47/47 (last run before phase 5, nothing in its path changed).
- **Plugins** are on the loader:
  - **immich-raw 1.1.0** released 2026-11-30 (PR #13, tag `v1.1.0`): the first release on the
    loader. Checked before: `e2e/smoke.mjs` 21/21 against the standalone image (works without the
    loader: its own runtime starts), the buttons in both setups.
  - **immich-video 0.1.0** released 2026-11-30 (repository public, tag `v0.1.0`, image workflow
    and CI added).
  - The `-loader` worktrees (`/projects/immich-*-loader`, branch `feature/plugin-loader`) are
    merged and can be removed.
  - Both depend on `@immich-frontend-plugins/kit` `^0.1.0` from npm; their own Docker images
    build (checked 2026-11-30: each serves its `plugin.json`). `--real` still builds them from
    snapshots with this checkout's kit, so kit changes can be tried before publishing.
- **Demo** ([demo/compose.yml](demo/compose.yml)): Immich 3.4 + the loader + both plugins (and
  the culler) built from the sibling checkouts, with both repos' example media and the Big Buck
  Bunny clips from `/projects/demo-videos`, on port 8091, open to the local network
  (http://192.168.1.77:8091 at the time; login admin@example.com / admin@example.com).
- **HTTPS image** (`deploy/https`): Caddy 2.11.9 with duckdns v0.5.0 and cloudflare v0.2.4. The
  entrypoint picks the provider and checks the settings. Getting a real certificate isn't tested
  (no DuckDNS or Cloudflare token here); the e2e runs the image with Caddy's test certificate.
- **Kit on npm:** `@immich-frontend-plugins/kit` 0.1.0, published 2026-11-30 by `kit.yml` from
  the tag `kit-v0.1.0`, with provenance. npm account `framewright`, organisation
  `immich-frontend-plugins`; the workflow publishes with the `NPM_TOKEN` secret (a granular
  token with an expiry).
- **CI** (`.github/workflows/`): `ci.yml` (checks; e2e with `--https`) passes on GitHub.
- **Images v0.2.0** published (tag `v0.2.0`; v0.1.0 before): `immich-plugin-loader` and
  `immich-plugin-loader-https`, amd64 + arm64, public.

- **Start page on `/` (2026-12-03, loader 0.2.0 released, images `:0.2`; installed on
  the user's Android phone from `/` and working):** `LANDING` on the loader
  (`page` = `index.html` from `/landing`, or a path/URL to redirect to). The page gets Immich's
  manifest, so the app installs from it and opens on it. Docs: installation.md "Your own start
  page". Why: a reverse proxy sent `/` to its own `/home/` page, which has no manifest, so
  Android offered no install there (Chrome finds the manifest and no errors on Immich's
  pages).

- **Immich 4.0 (2026-12-30):** the loader needs no change. `npm run e2e -- --real --immich4`
  (new option, `e2e/compose.immich4.yml`: v4.0.1, Postgres 19 / VectorChord 1.5) passes 55/56;
  the one failure is immich-raw's manifest listing only 3.3/3.4 (`immichUntested`, a status-page
  warning, as designed) until immich-raw adds 4.0. 4.0's new Content-Security-Policy allows the
  `<script src="/immich-plugins/loader.js">` we add (same origin; Immich's inline scripts keep
  their hashes, sub_filter only touches `</head>`); its top-level routes are the same as 3.4's
  (`RESERVED_NAMES` unchanged); its page head still lacks the iOS tags we add. Selectors noted
  as checked on 4.0.1 in `dom.ts`. Also fixed in the e2e: `plugins/Dockerfile` fills in
  immich-raw's newer template variables (`HEIC_DECODER`, `LIBHEIF_URL`; nginx refused to start
  without them), the stubs list 4.0, and the seed turns off Immich's version check (Immich 3.4
  now announces 4.0.1 in a dialog that took the clicks: the plain `npm run e2e` failed on that).

## Next (each needs the user)

1. **Trusted publishing for the kit** (optional): on npmjs.com the package's Settings → Trusted
   Publisher → GitHub Actions (`LorinMuehlebach` / `immich-plugins` / `kit.yml`), then drop
   `NODE_AUTH_TOKEN` from `kit.yml` and delete the `NPM_TOKEN` secret and the npm token. Until
   then, renew the token before it expires for the next kit release.
2. **Releasing the kit:** bump `packages/kit/package.json`, push the tag `kit-v<version>` (ask
   first).
4. **Devices** (needs HTTPS): Android Chrome done 2026-12-03 (from the start page); iOS Safari, desktop Chrome/Edge: install, plugin
   page inside the app, back, shortcuts (not on iOS). Correct the install steps on the status
   page (`apps/status/src/lib/platform.ts`) if a browser's menu wording differs.
5. **A real certificate**: run `deploy/https` once with a DuckDNS token (and a Cloudflare zone if
   one is at hand).
6. immich-raw's pages still lack `viewport-fit=cover` and safe-area insets.
8. "Proposed, not decided: knowing what a plugin runs" in the plan: the user's to decide.
9. **Public demo** (plan: "Proposed, not decided: a public demo where nothing is kept",
   2026-12-03): shared non-admin login, a guard in front, hourly reset from a golden snapshot.
   Decided: no uploads (write allowlist, upload endpoints refused, 64 KB body cap), so the
   plugins' Save to Immich doesn't work there; Download does. Its other open points are the
   user's to decide before building.

## Things to know

- Sibling repos: read their `CLAUDE.md` before touching them. immich-raw releases go as a
  "Release x.y.z" PR from `testing` to `main`, then a `v*` tag and a GitHub release (1.0.2 was
  merged but never tagged).
- immich-raw's e2e scripts on Linux: `BROWSER_CHANNEL=chromium` (they default to Edge) and
  `node_modules/.bin/playwright-core install chromium` once; saving takes ~3 min without a GPU.
- immich-raw has a flaky test: `packages/decoder/src/libraw.test.ts` "stops a running
  full-resolution decode" fails now and then on its own branch too.
- Immich versions the selectors were checked against: 3.3.6, 3.4.0 and 4.0.1 (the account-menu
  ones 3.4.0 and 4.0.1); the e2e confirms 3.4.0 (`npm run e2e`) and 4.0.1 (`--immich4`).
- Docker from the devcontainer talks to the host's daemon; every `docker` call asks for approval.
  Host ports in use: 8089 (immich-video local), 8090 (an immich-raw demo), 8091 (demo/); the e2e uses 8095,
  8096 (`--real`) and 8443 (`--https`).
- Playwright's `context.request` resolves names in Node, not with the browser's
  `--host-resolver-rules`: log in from the page for made-up hosts (`immich.test`).
- GitHub: https://github.com/LorinMuehlebach/immich-plugins (public). `gh` is installed and
  logged in. No image is published yet.
