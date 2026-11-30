# Continue here

Handoff notes for the next session. Trim this file as the open points get done.

## Where things stand (2026-11-30)

All six phases of `docs/plan.md` are built; what is left needs a decision, a device or a push.

- **Here** (`main`, pushed; repository public): the kit, `loader.js`, the
  loader image, the status page and menu entry, the manifest shortcuts and iOS tags, the HTTPS
  image, CI workflows, docs (installation, HTTPS, install as an app, writing a plugin, migration).
- **Checks:** `npm test` (151), `npm run check`, `npm run build`, `npm run kit:package`; `npm run e2e -- --https`
  43/43; `npm run e2e -- --real` 47/47 (last run before phase 5, nothing in its path changed).
- **Plugins** (branches `feature/plugin-loader`, merged locally into the branches the users work
  on: immich-video `main`, immich-raw `testing`; nothing pushed):
  - immich-video in `/projects/immich-video-loader` (from `main`);
  - immich-raw in `/projects/immich-raw-loader` (with `testing` merged in: the auto-stack
    selection button is gone, it's in the cull view now); its HTTPS guide points loader users
    here.
  - Both depend on `@immich-frontend-plugins/kit` `^0.1.0` from npm; their own Docker images
    build (checked 2026-11-30: each serves its `plugin.json`). `--real` still builds them from
    snapshots with this checkout's kit, so kit changes can be tried before publishing.
- **Demo** ([demo/compose.yml](demo/compose.yml)): Immich 3.4 + the loader + both plugins (and
  the culler) built from the sibling checkouts, with both repos' example media, on port 8091.
- **HTTPS image** (`deploy/https`): Caddy 2.11.9 with duckdns v0.5.0 and cloudflare v0.2.4. The
  entrypoint picks the provider and checks the settings. Getting a real certificate isn't tested
  (no DuckDNS or Cloudflare token here); the e2e runs the image with Caddy's test certificate.
- **Kit on npm:** `@immich-frontend-plugins/kit` 0.1.0, published 2026-11-30 by `kit.yml` from
  the tag `kit-v0.1.0`, with provenance. npm account `framewright`, organisation
  `immich-frontend-plugins`; the workflow publishes with the `NPM_TOKEN` secret (a granular
  token with an expiry).
- **CI** (`.github/workflows/`): `ci.yml` (checks; e2e with `--https`) passes on GitHub.
  `images.yml` publishes both images on a `v*` tag; it hasn't run yet.

## Next (each needs the user)

1. **Trusted publishing for the kit** (optional): on npmjs.com the package's Settings → Trusted
   Publisher → GitHub Actions (`LorinMuehlebach` / `immich-plugins` / `kit.yml`), then drop
   `NODE_AUTH_TOKEN` from `kit.yml` and delete the `NPM_TOKEN` secret and the npm token. Until
   then, renew the token before it expires for the next kit release.
2. **Releasing the kit:** bump `packages/kit/package.json`, push the tag `kit-v<version>` (ask
   first).
3. **Tag v0.1.0** to publish the images (ask first).
4. **Devices** (needs HTTPS): Android Chrome, iOS Safari, desktop Chrome/Edge: install, plugin
   page inside the app, back, shortcuts (not on iOS). Correct the install steps on the status
   page (`apps/status/src/lib/platform.ts`) if a browser's menu wording differs.
5. **A real certificate**: run `deploy/https` once with a DuckDNS token (and a Cloudflare zone if
   one is at hand).
6. **Plugin branches**: push immich-video `main` and immich-raw `testing` when asked (both
   GitHub repos are private). Standalone
   mode with the real images isn't checked end to end. immich-raw's pages still lack
   `viewport-fit=cover` and safe-area insets.
8. "Proposed, not decided: knowing what a plugin runs" in the plan: the user's to decide.

## Things to know

- Sibling repos: read their `CLAUDE.md` before touching them; work in the `-loader` worktrees.
- immich-raw has a flaky test: `packages/decoder/src/libraw.test.ts` "stops a running
  full-resolution decode" fails now and then on its own branch too.
- Immich versions the selectors were checked against: 3.3.6 and 3.4.0 (the account-menu ones
  3.4.0 only); the e2e confirms 3.4.0 in a real Immich.
- Docker from the devcontainer talks to the host's daemon; every `docker` call asks for approval.
  Host ports in use: 8089 (immich-video local), 8090 (an immich-raw demo), 8091 (demo/); the e2e uses 8095,
  8096 (`--real`) and 8443 (`--https`).
- Playwright's `context.request` resolves names in Node, not with the browser's
  `--host-resolver-rules`: log in from the page for made-up hosts (`immich.test`).
- GitHub: https://github.com/LorinMuehlebach/immich-plugins (public). `gh` is installed and
  logged in. No image is published yet.
