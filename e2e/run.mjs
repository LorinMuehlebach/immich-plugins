// End-to-end checks of the loader against a real Immich 3.4 (e2e/compose.yml):
//   npm run e2e                 start the stack, seed, check, remove it
//   npm run e2e -- --keep       leave it running afterwards (http://127.0.0.1:8095)
//   npm run e2e -- --no-up      use a stack that is already running
//   npm run e2e -- --real       also the real immich-raw and immich-video, built from their
//                               branches (IMMICH_RAW_DIR, IMMICH_VIDEO_DIR; default: the
//                               ../immich-raw-loader and ../immich-video-loader worktrees)
//   npm run e2e -- --https      also the HTTPS image (deploy/https) in front of the loader, with
//                               Caddy's test certificate for immich.test (port 8443)
//   npm run e2e -- --immich4    the same against Immich 4 (e2e/compose.immich4.yml)
// Needs Docker and Playwright's Chromium (npx playwright-core install chromium-headless-shell).
// Results: e2e/out/results.json, screenshots in e2e/out/.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const BASE = `http://127.0.0.1:${process.env.E2E_PORT ?? 8095}`;
const LOGIN = { email: 'admin@example.com', password: 'immich-plugins-e2e' };
const args = new Set(process.argv.slice(2));
const REAL = args.has('--real');
const HTTPS = args.has('--https');
const IMMICH4 = args.has('--immich4');
// Only the profiles asked for: "real" builds from e2e/out/ctx/, which exists only with --real.
const COMPOSE = ['compose', '-f', join(HERE, 'compose.yml'), ...(IMMICH4 ? ['-f', join(HERE, 'compose.immich4.yml')] : []), '--profile', 'late', ...(REAL ? ['--profile', 'real'] : []), ...(HTTPS ? ['--profile', 'https'] : [])];
const PLUGIN_DIRS = {
  'immich-raw': resolve(process.env.IMMICH_RAW_DIR ?? join(HERE, '../../immich-raw-loader')),
  'immich-video': resolve(process.env.IMMICH_VIDEO_DIR ?? join(HERE, '../../immich-video-loader')),
};

/** The committed state of each plugin branch, as a clean build context (no node_modules). */
function snapshotPlugins() {
  for (const [name, dir] of Object.entries(PLUGIN_DIRS)) {
    const dest = join(OUT, 'ctx', name);
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    const r = spawnSync('sh', ['-c', 'git -C "$1" archive HEAD | tar -x -C "$2"', 'sh', dir, dest], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`git archive of ${dir} failed`);
    const head = spawnSync('git', ['-C', dir, 'log', '--oneline', '-1'], { encoding: 'utf8' }).stdout.trim();
    console.log(`${name}: ${dir} at ${head}`);
  }
}

mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, ...(detail === undefined ? {} : { detail }) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`);
}

function docker(...rest) {
  const r = spawnSync('docker', [...COMPOSE, ...rest], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`docker compose ${rest.join(' ')} failed (${r.status})`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, timeoutMs, everyMs = 1000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // not yet
    }
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(everyMs);
  }
}

// --- Immich API (through the loader) --------------------------------------------------------
let token = '';
async function api(method, path, body, headers = {}) {
  const init = { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers } };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${BASE}/api${path}`, init);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // not JSON
  }
  return { status: res.status, json, text };
}

/** A small PNG of one colour; different seeds give different files (Immich deduplicates by checksum). */
function png(seed, size = 64) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + size * 3);
  for (let x = 0; x < size; x++) row.set([(seed * 80) & 255, (x * 4) & 255, (seed * 150 + 60) & 255], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function upload(name, bytes, type) {
  const form = new FormData();
  const date = new Date().toISOString();
  form.append('assetData', new Blob([bytes], { type }), name);
  form.append('deviceAssetId', `${name}-${Date.now()}`);
  form.append('deviceId', 'immich-plugins-e2e');
  form.append('fileCreatedAt', date);
  form.append('fileModifiedAt', date);
  form.append('filename', name);
  return api('POST', '/assets', form);
}

async function seed() {
  await until('Immich through the loader', async () => (await api('GET', '/server/ping')).json?.res === 'pong', 180_000, 2000);
  await api('POST', '/auth/admin-sign-up', { ...LOGIN, name: 'Admin' });
  const login = await api('POST', '/auth/login', LOGIN);
  token = login.json?.accessToken;
  if (!token) throw new Error(`login failed: ${login.status} ${login.text}`);
  await api('POST', '/system-metadata/admin-onboarding', { isOnboarded: true });
  await api('PUT', '/users/me/onboarding', { isOnboarded: true });
  // No "new version available" dialog over the pages: an older Immich (3.4 once 4.0 is out)
  // announces the newer release, and the dialog takes the clicks meant for the buttons.
  const config = await api('GET', '/system-config');
  const off = await api('PUT', '/system-config', { ...config.json, newVersionCheck: { ...config.json?.newVersionCheck, enabled: false } });
  if (off.status !== 200) throw new Error(`turning off the version check failed: ${off.status} ${off.text}`);
  const ids = [];
  for (const seedNo of [1, 2]) {
    const r = await upload(`stub-${seedNo}.png`, png(seedNo), 'image/png');
    if (!r.json?.id) throw new Error(`upload failed: ${r.status} ${r.text}`);
    ids.push(r.json.id);
  }
  // Wait until Immich has made the thumbnails, so the timeline shows them.
  for (const id of ids) await until(`thumbnail of ${id}`, async () => (await fetch(`${BASE}/api/assets/${id}/thumbnail`, { headers: { Authorization: `Bearer ${token}` } })).ok, 120_000);
  return ids;
}

async function pluginsFile() {
  const res = await fetch(`${BASE}/immich-plugins/plugins.json`, { cache: 'no-store' });
  return res.json();
}

const ourButtons = (page, root) =>
  page.$$eval(`${root} > [data-immich-plugin]`, (els) => els.map((el) => el.getAttribute('data-immich-plugin')));

async function main() {
  if (!args.has('--no-up')) {
    docker('down', '-v', '--remove-orphans');
    if (REAL) snapshotPlugins();
    const real = REAL ? ['immich-raw', 'immich-video', 'loader-real'] : [];
    const https = HTTPS ? ['https'] : [];
    docker('up', '-d', '--build', '--wait', 'immich-server', 'loader', 'stub-good', 'stub-throws', 'stub-service', ...real, ...https);
  }
  const loaderStarted = Date.now();
  const [a, b] = await seed();

  // --- plugins.json ---------------------------------------------------------------------------
  const file = await until('first plugin check', async () => {
    const f = await pluginsFile();
    return f.plugins.length ? f : null;
  }, 30_000);
  const byName = Object.fromEntries(file.plugins.map((p) => [p.name, p]));
  check('plugins.json: Immich version', file.immichVersion === (IMMICH4 ? '4.0.1' : '3.4.0'), file.immichVersion);
  check('plugins.json: stub-good ok', byName['stub-good']?.status === 'ok', byName['stub-good']);
  check('plugins.json: stub-throws ok (its buttons fail in the page, not its manifest)', byName['stub-throws']?.status === 'ok');
  const svc = byName['stub-service'];
  check('plugins.json: stub-service ok, optional backend shown as down', svc?.status === 'ok' && svc.services?.[0]?.name === 'backend' && svc.services[0].optional && !svc.services[0].ok, svc);
  check('plugins.json: stub-late (not started) unreachable', byName['stub-late']?.status === 'unreachable', byName['stub-late']);
  check('plugins.json: bad PLUGINS entry invalid, without its address', byName.api?.status === 'invalid' && !JSON.stringify(byName.api).includes('bad:80'), byName.api);

  // --- what the loader serves ------------------------------------------------------------------
  const html = await (await fetch(`${BASE}/photos`)).text();
  check('Immich pages get loader.js once', html.split('/immich-plugins/loader.js').length === 2);
  const apiRes = await fetch(`${BASE}/api/server/ping`, { headers: { 'Accept-Encoding': 'gzip' } });
  check('API responses are left alone', (await apiRes.text()).includes('pong') && !(apiRes.headers.get('content-type') ?? '').includes('html'));
  for (const path of ['/immich-plugins/loader.js', '/immich-plugins/immich-plugins.user.js', '/immich-plugins/', '/stub-good/plugin.json']) {
    const r = await fetch(`${BASE}${path}`);
    check(`serves ${path}`, r.ok, r.status);
  }
  const redirect = await fetch(`${BASE}/stub-good`, { redirect: 'manual' });
  check('/stub-good redirects to /stub-good/', redirect.status === 301 && redirect.headers.get('location') === '/stub-good/', redirect.status);

  // --- installing as an app ----------------------------------------------------------------------
  check('Immich pages get the iOS Home Screen tags', html.includes('<meta name="apple-mobile-web-app-capable" content="yes">') && html.includes('apple-mobile-web-app-title'));
  const manifest = await until("the manifest with the plugins' shortcuts", async () => {
    const r = await fetch(`${BASE}/manifest.json`);
    const m = await r.json();
    return m.shortcuts?.some((x) => x.url?.startsWith('/stub-good/')) ? { m, type: r.headers.get('content-type') } : null;
  }, 30_000).catch(() => null);
  const shortcuts = manifest?.m.shortcuts?.map((x) => x.url) ?? [];
  check("manifest: Immich's shortcuts, then the plugins'", JSON.stringify(shortcuts) === JSON.stringify(['/photos', '/albums', '/map', '/stub-good/?from=shortcut']), shortcuts);
  check('manifest: everything else as Immich sends it', manifest?.m.name === 'Immich' && manifest.m.start_url === '/' && manifest.m.display === 'standalone' && manifest.m.icons?.length === 2 && !('scope' in manifest.m), manifest?.m);
  check('manifest: served as application/manifest+json', (manifest?.type ?? '').startsWith('application/manifest+json'), manifest?.type);

  // --- LANDING=page: the admin's page at /, part of the app -------------------------------------
  const landing = await fetch(`${BASE}/`, { redirect: 'manual' });
  const landingHtml = await landing.text();
  check('landing: / is the page from /landing', landing.status === 200 && landingHtml.includes('data-landing="index"'), landing.status);
  check('landing: the page links Immich\'s manifest and gets the iOS tags', landingHtml.includes('<link rel="manifest" href="/manifest.json">') && landingHtml.includes('apple-mobile-web-app-capable'));
  check('landing: no loader.js on it (not an Immich page)', !landingHtml.includes('loader.js'));
  const more = await fetch(`${BASE}/immich-plugins/landing/more.html`);
  const moreHtml = await more.text();
  check('landing: the directory\'s other files under /immich-plugins/landing/, also part of the app', more.ok && moreHtml.includes('data-landing="more"') && moreHtml.includes('rel="manifest"'), more.status);

  // --- the browser -----------------------------------------------------------------------------
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const login = await context.request.post(`${BASE}/api/auth/login`, { data: LOGIN });
  if (!login.ok()) throw new Error(`browser login failed: ${login.status()}`);
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  let socketFrames = 0;
  page.on('websocket', (ws) => {
    if (ws.url().includes('/api/socket.io')) ws.on('framereceived', () => socketFrames++);
  });

  try {
    // Viewer: all valid buttons, in `order`, before Immich's own; the throwing one missing.
    const ACTIONS = '[data-testid="asset-viewer-navbar-actions"]';
    await page.goto(`${BASE}/photos/${a}`);
    await page.locator(ACTIONS).waitFor({ timeout: 60_000 });
    const viewerExpected = ['stub-good:first', 'stub-service:svc', 'stub-throws:fine', 'stub-good:second'];
    const viewer = await until('viewer buttons', async () => {
      const v = await ourButtons(page, ACTIONS);
      return v.length >= viewerExpected.length ? v : null;
    }, 15_000).catch(() => ourButtons(page, ACTIONS));
    check('viewer: plugin buttons in order, the throwing one missing', JSON.stringify(viewer) === JSON.stringify(viewerExpected), viewer);
    const firstIsOurs = await page.$eval(ACTIONS, (bar) => [...bar.children].slice(0, 4).every((el) => el.hasAttribute('data-immich-plugin')));
    const immichButtons = await page.$$eval(`${ACTIONS} > button:not([data-immich-plugin])`, (els) => els.length);
    check("viewer: before Immich's own buttons, which are still there", firstIsOurs && immichButtons > 0, { immichButtons });
    check('viewer: the throwing callback is logged under its name', consoleErrors.some((t) => t.includes('[immich-plugins] stub-throws:boom')), consoleErrors);
    await page.screenshot({ path: join(OUT, 'viewer.png') });

    // Next asset: still one set of buttons, now for that asset.
    await page.goto(`${BASE}/photos/${b}`);
    await page.locator(ACTIONS).waitFor();
    await until('buttons for the second asset', async () => (await page.getAttribute('[data-immich-plugin="stub-good:first"]', 'data-href'))?.endsWith(b), 15_000).catch(() => {});
    const second = await ourButtons(page, ACTIONS);
    const href = await page.getAttribute('[data-immich-plugin="stub-good:first"]', 'data-href');
    check('viewer: no duplicates after navigating, href for the new asset', JSON.stringify(second) === JSON.stringify(viewerExpected) && href === `/stub-good/?asset=${b}`, { second, href });

    await page.click('[data-immich-plugin="stub-good:first"]');
    await page.waitForURL(`**/stub-good/?asset=${b}`, { timeout: 15_000 }).catch(() => {});
    check('viewer: the button opens the plugin page through the loader', (await page.locator('h1').textContent().catch(() => '')) === 'stub-good', page.url());

    // Timeline: select all, then the selection toolbar.
    await page.goto(`${BASE}/photos`);
    await page.locator('[data-thumbnail-focus-container]').first().waitFor({ timeout: 60_000 });
    await until('Immich live updates (WebSocket)', async () => socketFrames > 0, 15_000).catch(() => {});
    check('WebSocket (Immich live updates) works through the loader', socketFrames > 0, { socketFrames });
    await page.keyboard.press('Control+a');
    const GROUP = '[data-testid="control-bar"] nav .ms-auto';
    await page.locator(GROUP).waitFor({ timeout: 15_000 });
    const selectionExpected = ['stub-good:sel', 'stub-service:svc-sel'];
    const selection = await until('selection buttons', async () => {
      const v = await ourButtons(page, GROUP);
      return v.length >= selectionExpected.length ? v : null;
    }, 15_000).catch(() => ourButtons(page, GROUP));
    check('selection: plugin buttons in order, the throwing one missing', JSON.stringify(selection) === JSON.stringify(selectionExpected), selection);
    await page.screenshot({ path: join(OUT, 'selection.png') });
    await page.click('[data-immich-plugin="stub-good:sel"]');
    await page.waitForURL('**/stub-good/?ids=**', { timeout: 15_000 }).catch(() => {});
    const query = new URLSearchParams(new URL(page.url()).search);
    const got = (query.get('ids') ?? '').split(',').filter(Boolean).sort();
    check('selection: onClick gets every selected id', JSON.stringify(got) === JSON.stringify([a, b].sort()) && query.get('expected') === '2' && query.get('page') === 'timeline', page.url());

    // Excluded pages: no buttons in the trash.
    await page.goto(`${BASE}/trash`);
    await page.waitForTimeout(2000);
    check('no plugin buttons in the trash', (await page.$$('[data-immich-plugin]')).length === 0);

    // "Plugins" in Immich's account menu leads to the status page.
    await page.goto(`${BASE}/photos`);
    await page.locator(`button[title*="${LOGIN.email}"]`).click();
    const menuEntry = page.locator('#account-info-panel [data-immich-plugins-menu]');
    const inMenu = await menuEntry.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    check('the account menu has Plugins', inMenu && (await menuEntry.textContent())?.trim() === 'Plugins');
    await page.screenshot({ path: join(OUT, 'account-menu.png') });
    if (inMenu) {
      await menuEntry.click();
      await page.waitForURL('**/immich-plugins/', { timeout: 15_000 }).catch(() => {});
    } else {
      await page.goto(`${BASE}/immich-plugins/`);
    }
    // The status page.
    const statusErrors = [];
    page.on('pageerror', (e) => statusErrors.push(e.message));
    await page.locator('[data-plugin="stub-good"]').waitFor({ timeout: 15_000 }).catch(() => {});
    const status = await page.evaluate(() => ({
      url: location.pathname,
      plugins: Object.fromEntries([...document.querySelectorAll('[data-plugin]')].map((el) => [el.getAttribute('data-plugin'), el.className.split(' ').find((c) => ['ok', 'warn', 'error'].includes(c))])),
      secure: document.querySelector('[data-fact="secure"]')?.textContent,
      installed: document.querySelector('[data-fact="installed"]')?.textContent,
      help: document.querySelector('[data-help]')?.getAttribute('data-help'),
    }));
    await page.screenshot({ path: join(OUT, 'status-page.png'), fullPage: true });
    check('status page: reached from the menu', status.url === '/immich-plugins/', status.url);
    check('status page: each plugin with its health', status.plugins['stub-good'] === 'ok' && status.plugins['stub-service'] === 'warn' && status.plugins['stub-late'] === 'error' && status.plugins.api === 'error', status.plugins);
    check('status page: secure context yes, not installed, install help shown', status.secure === 'yes' && status.installed === 'no' && ['prompt', 'steps'].includes(status.help), status);
    check('status page: no uncaught errors', statusErrors.length === 0, statusErrors);

    // The landing page as the browser sees it: Immich's manifest, and Immich one click away.
    await page.goto(`${BASE}/`);
    const cdp = await context.newCDPSession(page);
    const appManifest = await cdp.send('Page.getAppManifest');
    check('landing: the browser finds Immich\'s manifest on /', appManifest.url === `${BASE}/manifest.json` && appManifest.errors.length === 0, { url: appManifest.url, errors: appManifest.errors });
    await cdp.detach();
    await page.click('#to-more');
    await page.locator('[data-landing="more"]').waitFor({ timeout: 10_000 }).catch(() => {});
    check('landing: a relative link on / opens the directory\'s file', new URL(page.url()).pathname === '/immich-plugins/landing/more.html', page.url());
    await page.click('#back');
    await page.locator('[data-landing="index"]').waitFor({ timeout: 10_000 }).catch(() => {});
    check('landing: ./ from there comes back to /', new URL(page.url()).pathname === '/', page.url());
    await page.click('#to-immich');
    await page.waitForURL('**/photos', { timeout: 15_000 }).catch(() => {});
    const toImmich = await page.evaluate(() => ({ path: location.pathname, loader: !!document.querySelector('script[src="/immich-plugins/loader.js"]') }));
    check('landing: its link opens Immich, with the loader', toImmich.path === '/photos' && toImmich.loader, toImmich);

    // A plugin started after the loader shows up within 70 s.
    docker('up', '-d', 'stub-late');
    const lateStart = Date.now();
    const late = await until('stub-late in plugins.json', async () => (await pluginsFile()).plugins.find((p) => p.name === 'stub-late' && p.status === 'ok'), 75_000, 2000).catch(() => null);
    const lateSeconds = Math.round((Date.now() - lateStart) / 1000);
    check('a plugin started later appears within 70 s', !!late && lateSeconds <= 70, { lateSeconds, sinceLoaderStart: Math.round((Date.now() - loaderStarted) / 1000) });
    await page.goto(`${BASE}/photos/${a}`);
    await page.locator(ACTIONS).waitFor();
    const withLate = await until('late button', async () => {
      const v = await ourButtons(page, ACTIONS);
      return v.includes('stub-late:late') ? v : null;
    }, 15_000).catch(() => ourButtons(page, ACTIONS));
    check('…and its button shows after a reload', withLate.at(-1) === 'stub-late:late', withLate);
  } finally {
    await browser.close();
  }

  // A 100 MB upload through the loader (the mobile apps upload whole videos this way).
  const big = randomBytes(100 * 1024 * 1024);
  const started = Date.now();
  const up = await upload('big.mp4', big, 'video/mp4');
  check('a 100 MB upload goes through', up.status === 201 && !!up.json?.id, { status: up.status, seconds: (Date.now() - started) / 1000, body: up.json ?? up.text.slice(0, 200) });
  if (up.json?.id) await api('DELETE', '/assets', { ids: [up.json.id], force: true });
  return [a, b];
}

// --- HTTPS (--https) ----------------------------------------------------------------------------
/** `docker run` of the HTTPS image with `env`; its exit code and output. */
function runHttpsImage(env, ...cmd) {
  const envArgs = Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
  const r = spawnSync('docker', ['run', '--rm', ...envArgs, 'immich-plugin-loader-https:e2e', ...cmd], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

async function httpsChecks([photo]) {
  const port = process.env.E2E_HTTPS_PORT ?? 8443;
  const HBASE = `https://immich.test:${port}`;
  const plainPort = new URL(BASE).port;

  // The real entrypoint: a missing setting stops it with a message; the provider follows the token.
  const none = runHttpsImage({});
  check('https image: without settings it stops and says what to set', none.code === 1 && none.out.includes('set DNS_PROVIDER') && none.out.includes('deploy/https/README.md'), none);
  const which = runHttpsImage({ HTTPS_HOST: 'a.duckdns.org', DUCKDNS_TOKEN: '00000000-0000-0000-0000-000000000000' }, '--which');
  check('https image: picks DuckDNS from its token', which.code === 0 && which.out.trim() === '/etc/caddy/Caddyfile.duckdns', which);
  const modules = spawnSync('docker', ['run', '--rm', '--entrypoint', 'caddy', 'immich-plugin-loader-https:e2e', 'list-modules'], { encoding: 'utf8' }).stdout;
  check('https image: has the DuckDNS and Cloudflare DNS plugins', modules.includes('dns.providers.duckdns') && modules.includes('dns.providers.cloudflare'));

  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP immich.test 127.0.0.1`] });
  // Caddy's test certificate isn't trusted by the browser; a real one from Let's Encrypt is.
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1400, height: 900 } });
  try {
    // Logged in from the page: Node's own requests (context.request) don't use the browser's
    // mapping of immich.test to 127.0.0.1.
    const page = await context.newPage();
    const login = await until('Immich over HTTPS', async () => {
      await page.goto(`${HBASE}/api/server/ping`);
      const status = await page.evaluate(
        async (body) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status,
        LOGIN,
      );
      return status === 200 || status === 201;
    }, 60_000).catch(() => false);
    check('https: Immich answers through Caddy and the loader', login);
    let socketFrames = 0;
    page.on('websocket', (ws) => {
      if (ws.url().includes('/api/socket.io')) ws.on('framereceived', () => socketFrames++);
    });
    const ACTIONS = '[data-testid="asset-viewer-navbar-actions"]';
    await page.goto(`${HBASE}/photos/${photo}`);
    await page.locator(ACTIONS).waitFor({ timeout: 60_000 });
    const buttons = await until('buttons over HTTPS', async () => {
      const v = await ourButtons(page, ACTIONS);
      return v.includes('stub-good:first') ? v : null;
    }, 20_000).catch(() => ourButtons(page, ACTIONS));
    check('https: plugin buttons in the viewer', buttons.includes('stub-good:first'), buttons);
    await until('WebSocket over HTTPS', async () => socketFrames > 0, 15_000).catch(() => {});
    check('https: WebSocket (Immich live updates) works through Caddy', socketFrames > 0, { socketFrames });
    const proto = await page.evaluate(async () => (await fetch('/stub-good/forwarded-proto')).text());
    check('https: X-Forwarded-Proto https reaches the containers behind the loader', proto === 'https', proto);

    await page.goto(`${HBASE}/immich-plugins/`);
    await page.locator('[data-fact="secure"]').waitFor({ timeout: 15_000 });
    const secure = await page.textContent('[data-fact="secure"]');
    check('https: the status page says the connection is secure', secure === 'yes', secure);
    await page.screenshot({ path: join(OUT, 'https-status.png'), fullPage: true });

    // Plain HTTP on a name other than localhost: no secure context, so the page explains HTTPS.
    await page.goto(`http://immich.test:${plainPort}/immich-plugins/`);
    await page.locator('[data-help]').waitFor({ timeout: 15_000 });
    const plain = await page.evaluate(() => ({ secure: document.querySelector('[data-fact="secure"]')?.textContent, help: document.querySelector('[data-help]')?.getAttribute('data-help'), link: document.querySelector('[data-help] a')?.getAttribute('href') }));
    await page.screenshot({ path: join(OUT, 'http-status.png'), fullPage: true });
    check('http: the status page explains HTTPS and links to its guide', plain.secure === 'no' && plain.help === 'needs-https' && (plain.link ?? '').includes('deploy/https'), plain);
  } finally {
    await browser.close();
  }
}

// --- the real plugins (--real) -------------------------------------------------------------------
async function realPlugins([photo]) {
  const RBASE = `http://127.0.0.1:${process.env.E2E_REAL_PORT ?? 8096}`;
  // This loader has LANDING=/albums.
  const rootRedirect = await fetch(`${RBASE}/`, { redirect: 'manual' });
  check('real: LANDING=/albums redirects / (and only /)', rootRedirect.status === 302 && rootRedirect.headers.get('location') === '/albums' && (await fetch(`${RBASE}/photos`, { redirect: 'manual' })).status === 200, rootRedirect.status);
  // A short real video, for immich-video's button and editor.
  const mp4 = join(OUT, 'clip.mp4');
  const ff = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4], { stdio: 'inherit' });
  if (ff.status !== 0) throw new Error('ffmpeg failed');
  const up = await upload('clip.mp4', readFileSync(mp4), 'video/mp4');
  const video = up.json?.id;
  if (!video) throw new Error(`video upload failed: ${up.status} ${up.text}`);
  await until('video thumbnail', async () => (await fetch(`${BASE}/api/assets/${video}/thumbnail`, { headers: { Authorization: `Bearer ${token}` } })).ok, 120_000);

  const file = await until('both real plugins checked', async () => {
    const f = await (await fetch(`${RBASE}/immich-plugins/plugins.json`, { cache: 'no-store' })).json();
    return f.plugins.length === 2 && f.plugins.every((p) => p.status === 'ok') ? f : null;
  }, 90_000).catch(async () => (await fetch(`${RBASE}/immich-plugins/plugins.json`)).json());
  const raw = file.plugins.find((p) => p.name === 'immich-raw');
  const vid = file.plugins.find((p) => p.name === 'immich-video');
  check('real: immich-raw ok, tested with this Immich', raw?.status === 'ok' && raw.immichUntested === false, raw);
  check('real: immich-raw lists the culler as an optional service (not running here)', raw?.services?.[0]?.name === 'culler' && raw.services[0].optional && !raw.services[0].ok, raw?.services);
  check('real: immich-video ok', vid?.status === 'ok' && vid.immichUntested === false, vid);
  const realManifest = await until('the real plugins in the manifest', async () => {
    const m = await (await fetch(`${RBASE}/manifest.json`)).json();
    return m.shortcuts?.length === 5 ? m : null;
  }, 30_000).catch(async () => (await fetch(`${RBASE}/manifest.json`)).json());
  check('real: the manifest lists RAW editor and Video editor', JSON.stringify(realManifest.shortcuts?.slice(3)) === JSON.stringify([{ name: 'RAW editor', url: '/immich-raw/' }, { name: 'Video editor', url: '/immich-video/' }]), realManifest.shortcuts);

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const login = await context.request.post(`${RBASE}/api/auth/login`, { data: LOGIN });
  if (!login.ok()) throw new Error(`browser login failed: ${login.status()}`);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(`${page.url()}: ${e.message}`));
  const ACTIONS = '[data-testid="asset-viewer-navbar-actions"]';
  const viewerButtons = async (id, expected) => {
    await page.goto(`${RBASE}/photos/${id}`);
    await page.locator(ACTIONS).waitFor({ timeout: 60_000 });
    if (await page.locator('[data-dialog-overlay][data-state="open"]').count()) await page.keyboard.press('Escape');
    return until(`viewer buttons on ${id}`, async () => {
      const v = await ourButtons(page, ACTIONS);
      return JSON.stringify(v) === JSON.stringify(expected) ? v : null;
    }, 20_000).catch(() => ourButtons(page, ACTIONS));
  };

  try {
    const onPhoto = await viewerButtons(photo, ['immich-raw:edit']);
    check('real: a photo (not a RAW) gets immich-raw\'s Edit, no video button', JSON.stringify(onPhoto) === '["immich-raw:edit"]', onPhoto);
    await page.screenshot({ path: join(OUT, 'real-viewer-photo.png') });
    await page.click('[data-immich-plugin="immich-raw:edit"]');
    await page.waitForURL(/\/immich-raw\/\?asset=/, { timeout: 15_000 });
    const rawBack = page.locator('button[aria-label="Back to Immich"]').first();
    const rawOpened = await rawBack.waitFor({ timeout: 90_000 }).then(() => true, () => false);
    await page.screenshot({ path: join(OUT, 'real-raw-editor.png') });
    check('real: immich-raw\'s editor opens through the loader', rawOpened, page.url());
    if (rawOpened) {
      await rawBack.click();
      const back = await page.waitForURL((u) => u.pathname === `/photos/${photo}`, { timeout: 15_000 }).then(() => true, () => false);
      check('real: immich-raw\'s Back to Immich returns to the same photo', back, page.url());
    }

    const onVideo = await viewerButtons(video, ['immich-video:edit']);
    check('real: a video gets immich-video\'s Edit video, no RAW button', JSON.stringify(onVideo) === '["immich-video:edit"]', onVideo);
    await page.screenshot({ path: join(OUT, 'real-viewer-video.png') });
    await page.click('[data-immich-plugin="immich-video:edit"]');
    await page.waitForURL(/\/immich-video\/\?asset=/, { timeout: 15_000 });
    const videoClose = page.locator('button[aria-label="Close"]').first();
    const videoOpened = await videoClose.waitFor({ timeout: 60_000 }).then(() => true, () => false);
    await page.screenshot({ path: join(OUT, 'real-video-editor.png') });
    check('real: immich-video\'s editor opens through the loader', videoOpened, page.url());
    if (videoOpened) {
      // A new project starts unsaved, so Close asks "Leave without saving the changes?".
      page.once('dialog', (d) => void d.accept());
      await videoClose.click();
      const back = await page.waitForURL((u) => u.pathname === `/photos/${video}`, { timeout: 15_000 }).then(() => true, () => false);
      check('real: immich-video\'s Close returns to the same video', back, page.url());
    }

    // Both plugins' selection buttons, in the agreed order (no Auto-stack: no culler here).
    await page.goto(`${RBASE}/photos`);
    await page.locator('[data-thumbnail-focus-container]').first().waitFor({ timeout: 60_000 });
    await page.keyboard.press('Control+a');
    const GROUP = '[data-testid="control-bar"] nav .ms-auto';
    await page.locator(GROUP).waitFor({ timeout: 15_000 });
    const expected = ['immich-raw:export', 'immich-raw:geotag', 'immich-raw:review', 'immich-video:make'];
    const sel = await until('real selection buttons', async () => {
      const v = await ourButtons(page, GROUP);
      return JSON.stringify(v) === JSON.stringify(expected) ? v : null;
    }, 20_000).catch(() => ourButtons(page, GROUP));
    check('real: both plugins\' selection buttons, in order', JSON.stringify(sel) === JSON.stringify(expected), sel);
    await page.screenshot({ path: join(OUT, 'real-selection.png') });
    await page.click('[data-immich-plugin="immich-video:make"]');
    const made = await page.waitForURL(/\/immich-video\/\?/, { timeout: 15_000 }).then(() => true, () => false);
    await page.locator('button[aria-label="Close"]').first().waitFor({ timeout: 60_000 }).catch(() => {});
    await page.screenshot({ path: join(OUT, 'real-make-video.png') });
    check('real: Make a video hands the selection to immich-video (same tab)', made && /[?&](new|asset)=/.test(page.url()), page.url());
    check('real: no uncaught errors on the pages', pageErrors.length === 0, pageErrors);
  } finally {
    await browser.close();
  }
}

let failed = false;
try {
  const ids = await main();
  if (REAL) await realPlugins(ids);
  if (HTTPS) await httpsChecks(ids);
} catch (err) {
  failed = true;
  console.error(err);
  check('the run finished', false, String(err));
} finally {
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  if (!args.has('--keep') && !args.has('--no-up')) {
    try {
      docker('down', '-v', '--remove-orphans');
    } catch (err) {
      console.error(err);
    }
  }
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(failed || bad.length ? 1 : 0);
