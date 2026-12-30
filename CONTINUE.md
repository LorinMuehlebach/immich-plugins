# Continue here

Handoff notes for the next session. Keep it short: how things are built belongs in
`docs/architecture.md`, what is open in `docs/roadmap.md`.

## State

- Released: loader images `v0.2.0` (`immich-plugin-loader`, `immich-plugin-loader-https`, amd64
  and arm64, with `LANDING`), kit `@immich-frontend-plugins/kit` 0.1.0 on npm (tag `kit-v0.1.0`,
  with provenance). immich-raw and immich-video depend on `^0.1.0` and run behind the loader.
- Immich 3.4 and 4.0 work without changes to the loader. Selectors are checked on 3.3.6, 3.4.0
  and 4.0.1 (`packages/kit/src/dom.ts`).
- CI (`.github/workflows/ci.yml`: checks, e2e with `--https`) passes on GitHub.

## Next (each needs the user)

See `docs/roadmap.md`. Releasing the kit: bump `packages/kit/package.json`, then push the tag
`kit-v<version>` (ask first). Images: a `v*` tag (ask first).

## Things to know

- Sibling repos `../immich-raw` and `../immich-video`: read their `CLAUDE.md` before touching
  them. Their new work goes on `testing`; releases are a "Release x.y.z" PR into `main`, then a
  `v*` tag.
- Checks: `npm test`, `npm run check`, `npm run build`, `npm run kit:package`; e2e:
  `npm run e2e` (Immich 3.4), `-- --immich4` (4.0.1), `-- --https`, `-- --real` (the real plugins
  built from the sibling checkouts with this checkout's kit, so kit changes can be tried before
  publishing).
- immich-raw's e2e scripts on Linux: `BROWSER_CHANNEL=chromium` (they default to Edge) and
  `node_modules/.bin/playwright-core install chromium` once; saving takes ~3 min without a GPU.
  `packages/decoder/src/libraw.test.ts` "stops a running full-resolution decode" is flaky there.
- Docker from the devcontainer talks to the host's daemon; every `docker` call asks for approval.
  Host ports: 8089 (immich-video's local stack), 8091 (`demo/`); the e2e uses 8095, 8096
  (`--real`) and 8443 (`--https`).
- Playwright's `context.request` resolves names in Node, not with the browser's
  `--host-resolver-rules`: log in from the page for made-up hosts (`immich.test`).
- The e2e seed turns off Immich's version check: otherwise Immich announces a new version in a
  dialog that takes the clicks.
