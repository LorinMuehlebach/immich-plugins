// End-to-end checks of the loader against a real Immich 3.4 (e2e/compose.yml):
//   npm run e2e                 start the stack, seed, check, remove it
//   npm run e2e -- --keep       leave it running afterwards (http://127.0.0.1:8095)
//   npm run e2e -- --no-up      use a stack that is already running
// Needs Docker and Playwright's Chromium (npx playwright-core install chromium-headless-shell).
// Results: e2e/out/results.json, screenshots in e2e/out/.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const BASE = `http://127.0.0.1:${process.env.E2E_PORT ?? 8095}`;
const LOGIN = { email: 'admin@example.com', password: 'immich-plugins-e2e' };
const args = new Set(process.argv.slice(2));
const COMPOSE = ['compose', '-f', join(HERE, 'compose.yml'), '--profile', 'late'];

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
    docker('up', '-d', '--build', '--wait', 'immich-server', 'loader', 'stub-good', 'stub-throws', 'stub-service');
  }
  const loaderStarted = Date.now();
  const [a, b] = await seed();

  // --- plugins.json ---------------------------------------------------------------------------
  const file = await until('first plugin check', async () => {
    const f = await pluginsFile();
    return f.plugins.length ? f : null;
  }, 30_000);
  const byName = Object.fromEntries(file.plugins.map((p) => [p.name, p]));
  check('plugins.json: Immich version', file.immichVersion === '3.4.0', file.immichVersion);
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
}

let failed = false;
try {
  await main();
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
