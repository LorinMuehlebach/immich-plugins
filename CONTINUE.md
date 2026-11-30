# Continue here

Handoff notes for the next session. Trim this file as the open points get done.

## Where things stand (2026-11-30)

All six phases of `docs/plan.md` are built; what is left needs a decision, a device or a push.

- **Here** (`main`, local commits, pushed up to phase 1 only): the kit, `loader.js`, the
  loader image, the status page and menu entry, the manifest shortcuts and iOS tags, the HTTPS
  image, CI workflows, docs (installation, HTTPS, install as an app, writing a plugin, migration).
- **Checks:** `npm test` (151), `npm run check`, `npm run build`, `npm run kit:package`; `npm run e2e -- --https`
  43/43; `npm run e2e -- --real` 47/47 (last run before phase 5, nothing in its path changed).
- **Plugins** (local branches `feature/plugin-loader`, not pushed):
  - immich-video in `/projects/immich-video-loader` (from `main`);
  - immich-raw in `/projects/immich-raw-loader` (from `feature/cull-review`, so it merges after
    that branch); its HTTPS guide points loader users here.
  - Both link the kit with `file:../../../immich-plugins/packages/kit` until kit 0.1 is on npm;
    their own Docker images can't build until then (`--real` builds them from snapshots).
  - The users' own working trees (`/projects/immich-raw`, `/projects/immich-video`) had
    uncommitted work and were not touched.
- **HTTPS image** (`deploy/https`): Caddy 2.11.9 with duckdns v0.5.0 and cloudflare v0.2.4. The
  entrypoint picks the provider and checks the settings. Getting a real certificate isn't tested
  (no DuckDNS or Cloudflare token here); the e2e runs the image with Caddy's test certificate.
- **CI** (`.github/workflows/`): `ci.yml` (checks; e2e with `--https`) on pull requests and main;
  `images.yml` publishes both images on a `v*` tag. Neither has run on GitHub yet.

## Next (each needs the user)

1. **Push** this repo's `main` (phases 2–6) and see CI run. Ask first.
2. **Publish kit 0.1** as `@immich-frontend-plugins/kit` (name decided). Ready: `npm run
   kit:package` builds and checks the package; `.github/workflows/kit.yml` publishes it on a
   `kit-v0.1.0` tag. Needs from the user: the npm organisation `immich-frontend-plugins`, the
   `NPM_TOKEN` secret, this repo public (for `--provenance`), and the go-ahead. Then swap the
   plugins' `file:` links for `^0.1.0` and check their own Dockerfiles build.
3. **Tag v0.1.0** to publish the images (ask first).
4. **Devices** (needs HTTPS): Android Chrome, iOS Safari, desktop Chrome/Edge: install, plugin
   page inside the app, back, shortcuts (not on iOS). Correct the install steps on the status
   page (`apps/status/src/lib/platform.ts`) if a browser's menu wording differs.
5. **A real certificate**: run `deploy/https` once with a DuckDNS token (and a Cloudflare zone if
   one is at hand).
6. **Plugin branches**: push / open PRs when asked (immich-video isn't on GitHub yet). Standalone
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
  Host ports in use: 8089 (immich-video local), 8090 (an immich-raw demo); the e2e uses 8095,
  8096 (`--real`) and 8443 (`--https`).
- Playwright's `context.request` resolves names in Node, not with the browser's
  `--host-resolver-rules`: log in from the page for made-up hosts (`immich.test`).
- GitHub: https://github.com/LorinMuehlebach/immich-plugins (private; make it public before
  publishing the kit). `gh` is installed and logged in. No image is published yet.
