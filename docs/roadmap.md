# Roadmap

What is still open. What is built is described in the [README](../README.md) and the guides in
`docs/`.

## Checks

- [ ] **Installing as an app on more devices** (needs HTTPS): iOS Safari (Add to Home Screen),
      desktop Chrome and Edge. Install, open a plugin page inside the app, go back, use a
      shortcut (not on iOS). Android Chrome works. Correct the install steps on the status page
      (`apps/status/src/lib/platform.ts`) where a browser's wording differs.
- [ ] **A real certificate:** run `deploy/https` once with a DuckDNS token, and with a Cloudflare
      zone. The e2e only uses Caddy's test certificate.

## Housekeeping

- [ ] **Trusted publishing for the kit:** on npmjs.com, the package's Settings → Trusted
      Publisher → GitHub Actions (`kit.yml`), then drop `NODE_AUTH_TOKEN` from `kit.yml` and
      delete the `NPM_TOKEN` secret. Until then, renew the token before a kit release.
- [ ] **Plugin pages on phones:** immich-raw's pages still lack `viewport-fit=cover` and
      safe-area insets (immich-video has them).
- [ ] **Remove the standalone pass-through** from immich-raw and immich-video, once users have
      moved to the loader.

## Proposed, not decided

### Knowing what a plugin runs

A scan can't prove that plugin code is harmless, and code in Immich's page can undo any guard.
What can be done: you know what you are running, it can't change unnoticed, and suspicious code
is pointed out. Keeps decision 4 (no installing from a web page).

1. **Pinning:** pin plugin images by digest in the docs; the loader records a hash of each
   plugin's `plugin.json` and `inject.js` on first sight, holds back a changed `inject.js` until
   the change is approved, and adds Subresource Integrity to the `<script>` tags. Open: where an
   update is approved (an env var, a command, or a button for admins).
2. **Declared hosts:** an optional `permissions.connect` in `plugin.json` (a `manifestVersion`
   bump) and a report-only Content-Security-Policy built from it, with the reports on the status
   page.
3. **A check** that warns about undeclared hosts, `eval`, obfuscation, cookie access and
   destructive Immich API calls, shown on the status page.

Real isolation (plugins in sandboxed iframes, Immich data only through a `postMessage` API with
permissions) would be contract v2 and reverses decision 8. Decide separately.

### A public demo where nothing is kept

Anyone logs in with a published, non-admin login and tries both plugins on sample media; the
instance resets to a snapshot every hour. Decided: no uploads (so Save to Immich doesn't work
there; Download does). A guard in front of the loader allows only listed writes, refuses the
upload endpoints and account, sharing and admin endpoints, caps request bodies, rate-limits and
shows a reset banner. Pinned images, no build from checkouts. Open: one shared account or one per
visitor, the reset interval, where it runs, whether the culler is included, and which videos.

The full write-ups of both proposals are in the history: `git show 284a8c4:docs/plan.md`.
