# Continue here

Handoff notes for the next session. Trim this file as the open points get done.

## Where things stand (2026-11-30)

- **Phase 1 (the kit)** done: `packages/kit` (`@immich-plugins/kit`), see `docs/plan.md`.
- **Phase 2 (the loader container)** done:
  - `packages/loader`: `loader.js` (10.7 kB, 4.3 kB gzip), `immich-plugins.user.js`, and the
    container's entrypoint (`src/host/`: `config.ts` PLUGINS → nginx locations, `status.ts`
    → `plugins.json` every 60 s, `main.ts` starts nginx and stays PID 1), bundled to
    `dist/entrypoint.mjs` (Node built-ins only).
  - `deploy/host/`: `Dockerfile` (nginx:1.29-alpine + Alpine's nodejs; the build runs `nginx -t`
    on the generated config), `nginx.conf.template` (from immich-video's), `proxy.conf`, a
    placeholder status page (`status/index.html`, replaced by `apps/status` in phase 4).
  - `deploy/compose.example.yml`, `deploy/snippets/` (nginx, Caddy; not tested end to end).
  - `e2e/`: `npm run e2e` (see `e2e/README.md`), stub plugins, Immich 3.4.
- `npm test` (unit), `npm run check` (two tsconfigs: browser, and `tsconfig.host.json` for the
  Node entrypoint), `npm run build`, `npm run e2e` pass.
- `plugins.json` is readable by every Immich user: it never carries the plugins' internal
  addresses (a test checks this, unit and e2e).
- Button ids must be unique among all of a plugin's buttons (viewer and selection); now said
  explicitly in the contract. The e2e caught a stub that broke this rule.
- GitHub: https://github.com/LorinMuehlebach/immich-plugins (private for now; immich-raw is
  public, make this one public before publishing the kit). `gh` is installed and logged in.
- The kit package is `private: true` with `.ts` exports: publishing (decision 2) needs a build
  to JS + `.d.ts` first; do that at "Publish kit 0.1" in phase 3 (ask first).

- **Phase 3 (moving the plugins)** mostly done, on local branches (not pushed):
  - immich-video `feature/plugin-loader` (worktree `/projects/immich-video-loader`, from
    `main`): kit copy deleted, `main.ts` one `registerPlugin` call, `plugin.json` with
    `apiVersion` and a shortcut, docs/compose point to the loader.
  - immich-raw `feature/plugin-loader` (worktree `/projects/immich-raw-loader`, from
    `feature/cull-review`, so it merges after that branch): `main.ts` one `registerPlugin`
    call, `selection.ts`/`selectors.ts` gone, `plugin.json` (culler optional, version from
    the release tag via `IMMICH_RAW_VERSION`), no own userscript, e2e selectors updated,
    kit listed in THIRD-PARTY-NOTICES. probe-versions: all fixtures max diff 0.
  - Both link the kit with `file:../../../immich-plugins/packages/kit` (decided: local link
    until kit 0.1 is published). Their own Docker images can't build until then;
    `npm run e2e -- --real` builds them from `git archive` snapshots with this kit
    (`e2e/plugins/Dockerfile`): 37/37 pass.
  - Selection buttons now open in the same tab (Shift/Ctrl/Cmd: new tab); decided with the user.
  - The users' own working trees (`/projects/immich-raw` on `feature/cull-review`,
    `/projects/immich-video` on `main`) had uncommitted work and were not touched.

- **Phase 4 (installing as an app)** done except the checks by hand on devices:
  - the entrypoint writes Immich's `/manifest.json` plus each `ok` plugin's `shortcut`
    (`packages/loader/src/host/manifest.ts`) every 60 s; nginx serves it (Immich's own until then);
  - the `sub_filter` adds the `apple-mobile-web-app-*` / `mobile-web-app-capable` tags (status bar
    `default`: Immich doesn't pad for a translucent one);
  - `apps/status` (Svelte 5) at `/immich-plugins/` replaces the placeholder: plugins with health,
    secure context, installed yes/no, install help per platform (`beforeinstallprompt` button);
  - **Plugins** in Immich's account menu (`packages/loader/src/menu.ts`, selectors in kit
    `dom.ts`, Immich 3.4.0), through the runtime's `onUpdate` hook (no second observer);
  - `docs/install-as-app.md`; the proxy snippets route `/manifest.json` and add the tags too.
  - e2e: 47/47 with `--real` (manifest, tags, menu entry, status page).

## Next

1. Check by hand (needs HTTPS on the device): Android Chrome, iOS Safari, desktop Chrome/Edge —
   install, plugin page opens inside the app, back returns, shortcuts (not on iOS).
2. Publish kit 0.1 (ask first): build to JS + `.d.ts`, drop `private`, choose the npm name
   (`@immich-plugins` org or `@lorinmuehlebach/immich-plugins-kit` with an alias); then swap
   the plugins' `file:` links for `^0.1.0` and check their own Dockerfiles build.
3. Standalone mode with the real images (each container alone on `2283:80`): check the
   bundled runtime shows their buttons; add it to `--real`.
4. immich-raw: `viewport-fit=cover` + safe-area insets on its pages (with phase 4).
5. Push the plugin branches / open PRs when the user asks (immich-video isn't on GitHub yet).
6. Phase 5 (HTTPS) in `docs/plan.md`.

## Things to know

- Sibling repos: `/projects/immich-raw` (on `feature/cull-review`; read its `CLAUDE.md` before
  touching it) and `/projects/immich-video` (its `CONTINUE.md` has its state). Work on the
  migration in the `-loader` worktrees, not in those working trees.
- immich-raw has a flaky test: `packages/decoder/src/libraw.test.ts` "stops a running
  full-resolution decode" fails now and then on its own branch too.
- Immich versions the selectors were checked against: 3.3.6 and 3.4.0 (the e2e confirms 3.4.0
  in a real Immich).
- Docker from the devcontainer talks to the host's daemon; every `docker` call asks for approval.
  Ports in use on the host: 8089 (immich-video local), 8090 (an immich-raw demo); the e2e uses
  8095 and 8096 (`--real`).
- No image is published yet (`ghcr.io/lorinmuehlebach/immich-plugin-loader`); that is phase 6's
  CI. Ask before pushing images.
