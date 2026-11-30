# Continue here

Handoff notes for the next session. Trim this file as the open points get done.

## Where things stand (2026-11-30)

- Only documents so far: [docs/plan.md](docs/plan.md) (decisions and phases) and
  [docs/plugin-contract.md](docs/plugin-contract.md) (contract v1, draft). No code, no
  `package.json` yet. `LICENSE` (AGPL-3.0-only) and `tsconfig.base.json` are copied from
  immich-video.
- Local git repo, one commit on `main`. No remote yet (planned:
  `LorinMuehlebach/immich-plugins`); ask before creating or pushing.

## Next

Phase 1 in `docs/plan.md`: set up the workspace and build `packages/kit` from immich-video's
`packages/kit` plus immich-raw's `packages/inject`.

## Things to know

- Sibling repos: `/projects/immich-raw` (branch work happens on feature branches; read its
  `CLAUDE.md` before touching it) and `/projects/immich-video` (its `CONTINUE.md` has its state).
  Don't change them before phase 3.
- Immich versions the selectors were checked against: 3.3.6 and 3.4.0.
- Docker from the devcontainer talks to the host's daemon; every `docker` call asks for approval.
