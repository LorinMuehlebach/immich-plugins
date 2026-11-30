# immich-plugins

Install frontend plugins for [Immich](https://immich.app) in one place.

Plugins are web apps that run on Immich's own address and add buttons to Immich's pages, for
example [immich-raw](https://github.com/LorinMuehlebach/immich-raw) (a RAW editor) and
[immich-video](https://github.com/LorinMuehlebach/immich-video) (a video editor). This repository
holds what they share:

- **the loader** (`immich-plugin-loader` container): takes Immich's port, serves every plugin
  under `/<name>/`, adds the plugins' buttons to Immich's pages and passes everything else on to
  Immich;
- **`@immich-plugins/kit`**: the browser code plugins use inside Immich's pages;
- **installing Immich as an app** on phones and computers, with the plugins inside it;
- **HTTPS on a home network** (`immich-plugin-loader-https`), which installing as an app needs.

**Status:** the kit and the loader container are built and pass the end-to-end checks against
Immich 3.4 ([e2e/](e2e/)). No published image yet; the plugins move onto it next. See [docs/plan.md](docs/plan.md) and
[docs/plugin-contract.md](docs/plugin-contract.md).

## Why a plugin loader

Immich has no way to add things to its web interface. Since v3.0 it has **plugins**, but they run
on the server: WebAssembly modules that add actions to
[Workflows](https://immich.app/blog/v3.0.0-release) (trigger → filters → actions). The web app
only shows a settings form for each one. A plugin cannot add a button, a page or an editor, and
Workflows itself is still a preview ([March 2026 recap](https://immich.app/blog/2026-march-recap),
[July 2026 recap](https://immich.app/blog/2026-july-recap)).

UI extensions aren't on the [roadmap](https://immich.app/roadmap). When someone asked for UI
plugins and theming ([#32702](https://github.com/immich-app/immich/discussions/32702), Oct 2026),
the maintainers' only answer was that custom CSS can be added in the admin panel. We found no
statement of the reasons. The likely ones: the team is still finishing server plugins, a UI API
would freeze the SvelteKit app's internals, which change every release, and third-party scripts
would run with the user's session.

So the loader adds this from outside Immich, without changing it:

- It sits in front of Immich on the same address, so plugin pages share Immich's login and the
  installed app.
- It adds one script to Immich's pages, and that script puts each plugin's buttons in place.
- It keeps the parts of Immich's page structure plugins rely on in one file
  (`packages/kit/src/dom.ts`), each part listed with the Immich versions it was checked against.
  When Immich changes, that is the one file to update.

If Immich adds UI extensions of its own, plugins should move to them. Work that suits a server
plugin (acting on assets when they are uploaded or recognised) can also be written as an Immich
Workflow plugin today.

## How installing a plugin will work

Add the plugin's container to the compose file you run Immich with, and add it to the loader's
list:

```yaml
  immich-plugin-loader:
    image: ghcr.io/lorinmuehlebach/immich-plugin-loader:latest
    ports: ['2283:80']
    environment:
      PLUGINS: immich-raw=http://immich-raw:80,immich-video=http://immich-video:80
```

Then `docker compose up -d`. A full example is in
[deploy/compose.example.yml](deploy/compose.example.yml); for your own reverse proxy see
[deploy/snippets/](deploy/snippets/). The plugins' buttons appear in Immich after a reload, and
`/immich-plugins/` shows whether each plugin is running.

## License

AGPL-3.0-only.
