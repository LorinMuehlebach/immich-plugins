# immich-plugins

The plugin loader for Immich frontend plugins: the shared browser kit, the host container that
puts plugins on Immich's address, installing Immich as an app, and HTTPS. Its first two plugins
are the sibling repos `/projects/immich-raw` and `/projects/immich-video`.

- **Starting a session:** read `CONTINUE.md` first, then `docs/plan.md`. The plan holds the
  decisions already made. Don't reopen them; if one turns out not to work, say so and ask.
- **The contract** (`docs/plugin-contract.md`) is what plugins rely on. Change it only together
  with `manifestVersion` / `apiVersion` and say how older plugins keep working.
- **Keep the loader small.** It is in the path of every Immich request, the mobile apps' uploads
  included. No plugin server code runs in it.
- **Nothing plugin-specific here.** No RAW or video code in the kit or the loader. Plugins
  describe themselves through `plugin.json` and `registerPlugin`.
- **Immich's DOM:** selectors live only in `packages/kit/src/dom.ts`, each with the Immich
  versions it was checked against.
- **Before calling a change done,** run `npm test`, `npm run check` and `npm run build`, and the
  e2e checks once they exist.
- **Update `CONTINUE.md`** at the end of a session: what's done, what's next.
