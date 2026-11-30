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

## Next

Phase 3 in `docs/plan.md`: move immich-video and immich-raw onto the loader (branches in each
repo; follow their `CLAUDE.md`). The step-by-step is `docs/migration.md`. Ask before publishing kit 0.1. immich-video isn't on GitHub yet
(`gh` can't find `LorinMuehlebach/immich-video`).

## Things to know

- Sibling repos: `/projects/immich-raw` (currently on `feature/cull-review`; read its
  `CLAUDE.md` before touching it) and `/projects/immich-video` (its `CONTINUE.md` has its state).
- Immich versions the selectors were checked against: 3.3.6 and 3.4.0 (the e2e confirms 3.4.0
  in a real Immich).
- Docker from the devcontainer talks to the host's daemon; every `docker` call asks for approval.
  Ports in use on the host: 8089 (immich-video local), 8090 (an immich-raw demo); the e2e uses
  8095.
- No image is published yet (`ghcr.io/lorinmuehlebach/immich-plugin-loader`); that is phase 6's
  CI. Ask before pushing images.
