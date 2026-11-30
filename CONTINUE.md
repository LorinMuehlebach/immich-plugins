# Continue here

Handoff notes for the next session. Trim this file as the open points get done.

## Where things stand (2026-11-30)

- **Phase 1 (the kit) is done.** `packages/kit` (`@immich-plugins/kit`): routes, dom (all
  Immich selectors, with versions), selection (one shared fetch wrapper), handoff
  (`withHandoff`), immich, manifest (`checkManifest`/`parseManifest`: apiVersion, services,
  shortcut, reserved names), pwa (`isInstalledApp`, `openPluginPage`), runtime + register
  (`registerPlugin`, one observer/history hooks per page), services (`serviceAvailable`,
  `plugins.json` types). 99 tests (happy-dom, against Immich 3.4 toolbar fixtures in
  `packages/kit/src/fixtures/immich-3.4.ts`, built from Immich v3.4.0's Svelte sources and
  @immich/ui 0.91). `npm test`, `npm run check` pass; `npm run build` has nothing to build yet.
- The runtime bundles to ~10 KB (4 KB gzip) as an IIFE (checked by hand with Vite).
- Contract (`docs/plugin-contract.md`, still a draft v1, no plugin uses it yet) got
  clarifications from the implementation: `ctx.newTab` for selection clicks, optional `title`,
  default `order` 100, `refresh`/`refreshPlugin`, `withHandoff(base, param, prefix, sel)`,
  `serviceAvailable(plugin, service)` returning null without a loader, `checkManifest`.
- The kit package is `private: true` with `.ts` exports: publishing (decision 2) needs a build
  to JS + `.d.ts` first; do that at "Publish kit 0.1" in phase 3 (ask first).
- GitHub: https://github.com/LorinMuehlebach/immich-plugins (private for now; immich-raw is
  public, make this one public before publishing the kit). `gh` is installed and logged in.

## Next

Phase 2 in `docs/plan.md`: `packages/loader` (loader.js IIFE + userscript), `deploy/host/`
(nginx template from immich-video, Node entrypoint writing `plugins.json` with the kit's
`checkManifest`/`supportsImmich` and the `PluginsFile` type from `services.ts`), Dockerfile,
compose example, e2e with stub plugins.

## Things to know

- Sibling repos: `/projects/immich-raw` (currently on `feature/cull-review`; read its
  `CLAUDE.md` before touching it) and `/projects/immich-video` (its `CONTINUE.md` has its state).
  Don't change them before phase 3.
- Immich versions the selectors were checked against: 3.3.6 and 3.4.0. The fixtures were
  written from the 3.4.0 sources, not captured from a running Immich; the phase 2 e2e is the
  real check.
- Docker from the devcontainer talks to the host's daemon; every `docker` call asks for approval.
