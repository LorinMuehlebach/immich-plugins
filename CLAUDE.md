# immich-plugins

The plugin loader for Immich frontend plugins: the shared browser kit, the host container that
puts plugins on Immich's address, installing Immich as an app, and HTTPS. Its first two plugins
are the sibling repos immich-raw and immich-video (checked out next to this one, `../immich-raw`
and `../immich-video`).

- **Starting a session:** read `CONTINUE.md` first, then `docs/architecture.md`. It holds the
  decisions already made. Don't reopen them; if one turns out not to work, say so and ask. Open
  work is in `docs/roadmap.md`.
- **The contract** (`docs/plugin-contract.md`) is what plugins rely on. Change it only together
  with `manifestVersion` / `apiVersion` and say how older plugins keep working.
- **Keep the loader small.** It is in the path of every Immich request, the mobile apps' uploads
  included. No plugin server code runs in it.
- **Nothing plugin-specific here.** No RAW or video code in the kit or the loader. Plugins
  describe themselves through `plugin.json` and `registerPlugin`.
- **Immich's DOM:** selectors live only in `packages/kit/src/dom.ts`, each with the Immich
  versions it was checked against.
- **Before calling a change done,** run `npm test`, `npm run check` and `npm run build`, and the
  e2e checks (`npm run e2e`).
- **At the end of a session** keep `CONTINUE.md` short and current, move what is built into the
  docs and take it off `docs/roadmap.md`.
