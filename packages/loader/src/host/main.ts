// The immich-plugin-loader container's entrypoint: writes nginx's config from IMMICH_URL,
// PLUGINS and LANDING, starts nginx, and rewrites /immich-plugins/plugins.json every 60 s.
//   node entrypoint.mjs           run (PID 1 in the container)
// Also writes Immich's manifest with the plugins' shortcuts (see manifest.ts).
//   node entrypoint.mjs --check   write the config and run `nginx -t`
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { readSettings, renderLanding, renderPluginLocations, renderServer, type Landing } from './config.ts';
import { immichManifest, withPluginShortcuts } from './manifest.ts';
import { changes, checkAll } from './status.ts';
import type { PluginsFile } from '@immich-frontend-plugins/kit/services';

const env = process.env;
const TEMPLATE = env.LOADER_TEMPLATE ?? '/etc/immich-plugins/nginx.conf.template';
const SERVER_CONF = env.LOADER_SERVER_CONF ?? '/etc/nginx/conf.d/default.conf';
const PLUGINS_CONF = env.LOADER_PLUGINS_CONF ?? '/etc/nginx/immich-plugins-locations.conf';
const LANDING_CONF = env.LOADER_LANDING_CONF ?? '/etc/nginx/immich-plugins-landing.conf';
// LANDING=page: the admin's own page for `/`, mounted here.
const LANDING_DIR = env.LOADER_LANDING_DIR ?? '/landing';
const PLUGINS_JSON = env.LOADER_PLUGINS_JSON ?? '/var/lib/immich-plugins/plugins.json';
// Immich's /manifest.json with the plugins' shortcuts; nginx serves Immich's own until it exists.
const MANIFEST_JSON = env.LOADER_MANIFEST_JSON ?? '/var/lib/immich-plugins/manifest.json';
const INTERVAL_MS = Number(env.LOADER_CHECK_INTERVAL ?? 60) * 1000;

const log = (msg: string) => console.log(`[immich-plugins] ${msg}`);

function writeAtomic(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, content);
  renameSync(`${path}.tmp`, path);
}

const settings = readSettings(env);
for (const e of settings.errors) log(`PLUGINS: skipped "${e.entry}": ${e.error}`);
writeAtomic(SERVER_CONF, renderServer(readFileSync(TEMPLATE, 'utf8'), settings));
writeAtomic(PLUGINS_CONF, renderPluginLocations(settings.plugins));
let landing: Landing = settings.landing;
if (settings.landingError) log(`LANDING: ${settings.landingError}; / stays Immich's`);
if (landing.kind === 'page' && !existsSync(`${LANDING_DIR}/index.html`)) {
  log(`LANDING=page, but there is no ${LANDING_DIR}/index.html (mount the page's directory there); / stays Immich's`);
  landing = { kind: 'immich' };
}
writeAtomic(LANDING_CONF, renderLanding(landing, LANDING_DIR));
log(`Immich: ${settings.immichUrl}; plugins: ${settings.plugins.map((p) => `${p.name}=${p.url}`).join(', ') || 'none'}`);
if (landing.kind !== 'immich') log(`/: ${landing.kind === 'page' ? `${LANDING_DIR}/index.html` : `redirects to ${landing.url}`}`);

if (process.argv.includes('--check')) {
  const result = spawnSync('nginx', ['-t'], { stdio: 'inherit' });
  process.exit(result.status ?? 1);
}

// Until the first check is done the page loads no plugins rather than failing.
let last: PluginsFile | null = null;
writeAtomic(PLUGINS_JSON, JSON.stringify({ immichVersion: null, checkedAt: new Date().toISOString(), plugins: [] } satisfies PluginsFile));

const nginx = spawn('nginx', ['-g', 'daemon off;'], { stdio: 'inherit' });
nginx.on('exit', (code, signal) => {
  log(`nginx stopped (${signal ?? code})`);
  process.exit(code ?? 1);
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  // SIGQUIT: nginx finishes the requests it is serving.
  process.on(signal, () => nginx.kill('SIGQUIT'));
}

async function check(): Promise<void> {
  try {
    const file = await checkAll(settings);
    writeAtomic(PLUGINS_JSON, JSON.stringify(file, null, 2));
    if (file.immichVersion !== last?.immichVersion) log(`Immich version: ${file.immichVersion ?? 'not answering'}`);
    for (const line of changes(last, file)) log(line);
    last = file;
    // Kept as it was when Immich doesn't answer.
    const manifest = withPluginShortcuts(await immichManifest(fetch, settings.immichUrl), file.plugins);
    if (manifest) writeAtomic(MANIFEST_JSON, JSON.stringify(manifest, null, 2));
  } catch (err) {
    log(`check failed: ${String(err)}`);
  }
  setTimeout(() => void check(), INTERVAL_MS).unref();
}
void check();
