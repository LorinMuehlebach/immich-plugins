# Your own reverse proxy

## Simplest: send everything to the loader

Point your proxy at the loader instead of at Immich (`http://immich-plugin-loader:80`, or the
host's port 2283). The loader does the rest. Your proxy must keep:

- `X-Forwarded-Proto` (Immich builds its links from it), and `Host`;
- WebSockets (`Upgrade` / `Connection` headers): Immich's live updates;
- no upload size limit and long timeouts: the mobile apps upload whole videos.

Immich's own reverse-proxy guide lists the same settings.

## Keeping Immich's traffic off the loader

If you'd rather your proxy talk to Immich directly, it has to do the loader's two jobs at the
edge itself, and send only `/immich-plugins/` and the plugins' paths to the loader:

- [`nginx.conf`](nginx.conf): nginx with `sub_filter`.
- [`Caddyfile`](Caddyfile): Caddy, which needs the `replace-response` plugin to add the script.

If your proxy can't change Immich's HTML, install the userscript instead:
`/immich-plugins/immich-plugins.user.js` (Violentmonkey or Tampermonkey; set its `@match` to
your Immich address).

Each new plugin then needs a location in your proxy as well as in `PLUGINS`.
