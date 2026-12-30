# End-to-end checks

`npm run e2e` starts a throwaway Immich 3.4 behind the loader (built from this checkout) with
stub plugins ([compose.yml](compose.yml)), seeds it, checks it in headless Chromium
([run.mjs](run.mjs)) and removes it again.

| Stub | What it is for |
|---|---|
| `stub-good` | Viewer buttons (order 10 and 30) and a selection button (order 10). |
| `stub-throws` | One viewer and one selection button whose `visible` throws or rejects: only those go missing. |
| `stub-service` | An optional service that is down: plugin `ok`, service shown as down. |
| `stub-late` | Started after the loader: must show up within 70 s, without a restart. |
| `api=http://bad:80` | A bad `PLUGINS` entry: `invalid` in plugins.json, without its address. |

It also checks that Immich's pages get `loader.js` once, that a 100 MB upload and Immich's
WebSocket work through the loader, and that the trash gets no buttons. For installing as an app:
`/manifest.json` has Immich's shortcuts plus the plugins', Immich's pages get the iOS tags,
**Plugins** in the account menu leads to the status page, and the status page shows each plugin. `nginx -t` on the
generated config runs when the image is built.

- `npm run e2e -- --keep`: leave the stack running (http://127.0.0.1:8095,
  admin@example.com / immich-plugins-e2e).
- `npm run e2e -- --no-up`: run the checks against a stack that is already up.
- `npm run e2e -- --real`: also the real immich-raw and immich-video behind a second loader
  (port 8096, `E2E_REAL_PORT`). They are built from a `git archive` of each plugin's branch
  (`IMMICH_RAW_DIR`, `IMMICH_VIDEO_DIR`; default `../immich-raw-loader` and
  `../immich-video-loader`) with this checkout's kit, by [plugins/Dockerfile](plugins/Dockerfile),
  so a change to the kit can be tried before it is published. Checks: plugins.json, the
  right button per asset type, both editors open and go back, both plugins' selection buttons in
  order, Make a video, no uncaught page errors. Needs `ffmpeg` for the test video.
- `npm run e2e -- --immich4`: the same checks against Immich 4.0.1 instead of 3.4.0
  ([compose.immich4.yml](compose.immich4.yml)); combines with the other options.
- `npm run e2e -- --https`: also the HTTPS image (deploy/https) in front of the loader on port
  8443 (`E2E_HTTPS_PORT`). Its real entrypoint is checked with `docker run` (messages, provider
  choice, both DNS plugins). For the HTTPS checks it runs with Caddy's own test certificate for
  `immich.test`, since there is no DuckDNS or Cloudflare token here: Immich, the buttons and the
  WebSocket over HTTPS, `X-Forwarded-Proto: https` reaching the plugins, and the status page over
  HTTPS and over plain HTTP. CI runs this one.
- `E2E_PORT`, `E2E_BIND`: where the loader listens (127.0.0.1:8095).

Needs Docker and Playwright's Chromium (`npx playwright-core install chromium-headless-shell`).
Results go to `e2e/out/results.json`, screenshots to `e2e/out/`.
