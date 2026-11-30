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

**Status:** the kit (`packages/kit`) is built and tested; the loader container is next. See [docs/plan.md](docs/plan.md) and
[docs/plugin-contract.md](docs/plugin-contract.md).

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

Then `docker compose up -d`. The plugins' buttons appear in Immich after a reload, and
`/immich-plugins/` shows whether each plugin is running.

## License

AGPL-3.0-only.
