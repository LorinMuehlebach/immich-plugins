// The container's settings (environment) and the nginx config made from them.
import { isValidPluginName, RESERVED_NAMES } from '@immich-frontend-plugins/kit/manifest';

export interface PluginEntry {
  name: string;
  /** Normalised upstream: scheme://host[:port], no path. */
  url: string;
}

export interface EntryError {
  /** The entry as written in PLUGINS (logged; not in plugins.json, which every user can read). */
  entry: string;
  /** The name, when one could be read. */
  name: string;
  error: string;
}

/** What `/` shows: Immich (as without the loader), the admin's own page, or a redirect. */
export type Landing = { kind: 'immich' } | { kind: 'page' } | { kind: 'redirect'; url: string };

export interface Settings {
  immichUrl: string;
  plugins: PluginEntry[];
  errors: EntryError[];
  landing: Landing;
  /** Set when LANDING couldn't be read; `/` then stays Immich's. */
  landingError?: string;
}

// Only what nginx can take as an upstream without escaping: a scheme, a host name or IP, a port.
const UPSTREAM = /^(https?):\/\/([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?|\[[0-9A-Fa-f:.]+\])(?::(\d{1,5}))?\/?$/;

/** `http://host:port` (no path), or null when it isn't a plain upstream URL. */
export function parseUpstream(value: string): string | null {
  const m = UPSTREAM.exec(value.trim());
  if (!m) return null;
  if (m[3] !== undefined && (Number(m[3]) < 1 || Number(m[3]) > 65535)) return null;
  return `${m[1]}://${m[2]}${m[3] !== undefined ? `:${m[3]}` : ''}`;
}

/** PLUGINS: `name=url` entries separated by commas or whitespace. Bad entries are reported, not fatal. */
export function parsePlugins(value: string | undefined): { plugins: PluginEntry[]; errors: EntryError[] } {
  const plugins: PluginEntry[] = [];
  const errors: EntryError[] = [];
  for (const entry of (value ?? '').split(/[,\s]+/).filter(Boolean)) {
    const eq = entry.indexOf('=');
    const name = eq < 0 ? entry : entry.slice(0, eq);
    const url = eq < 0 ? '' : entry.slice(eq + 1);
    const fail = (error: string) => errors.push({ entry, name, error });
    if (eq < 0) fail('expected name=url');
    else if (RESERVED_NAMES.has(name)) fail(`"${name}" is reserved (Immich or the loader uses that path)`);
    else if (!isValidPluginName(name)) fail('the name must match ^[a-z0-9][a-z0-9-]{0,62}$');
    else if (plugins.some((p) => p.name === name)) fail(`"${name}" is listed twice`);
    else {
      const upstream = parseUpstream(url);
      if (!upstream) fail('the url must look like http://container:80 (no path)');
      else plugins.push({ name, url: upstream });
    }
  }
  return { plugins, errors };
}

// A redirect target nginx can take as it is: a path on this site or an http(s) URL, without
// whitespace, quotes, `;`, `$`, `#` (a comment to nginx), braces or backslashes.
const TARGET_CHARS = "[A-Za-z0-9\\-._~!&()*+,=:@%/?\\[\\]]*";
const LANDING_PATH = new RegExp(`^/(?![/\\\\])${TARGET_CHARS}$`);
const LANDING_URL = new RegExp(`^https?://[A-Za-z0-9.-]+(?::\\d{1,5})?(?:/${TARGET_CHARS})?$`);

/** LANDING: unset or `immich`, `page` (the directory mounted at /landing), or where `/` redirects to. */
export function parseLanding(value: string | undefined): { landing: Landing; error?: string } {
  const v = (value ?? '').trim();
  if (v === '' || v === 'immich') return { landing: { kind: 'immich' } };
  if (v === 'page') return { landing: { kind: 'page' } };
  if (v === '/') return { landing: { kind: 'immich' }, error: 'LANDING=/ would redirect / to itself' };
  if (LANDING_PATH.test(v) || LANDING_URL.test(v)) return { landing: { kind: 'redirect', url: v } };
  return {
    landing: { kind: 'immich' },
    error: `LANDING must be "page", a path like /albums or a URL like https://example.com/, not ${JSON.stringify(v)}`,
  };
}

export function readSettings(env: Record<string, string | undefined>): Settings {
  const immichUrl = parseUpstream(env.IMMICH_URL ?? 'http://immich-server:2283');
  if (!immichUrl) throw new Error(`IMMICH_URL must look like http://immich-server:2283, not ${JSON.stringify(env.IMMICH_URL)}`);
  const { landing, error } = parseLanding(env.LANDING);
  return { immichUrl, ...parsePlugins(env.PLUGINS), landing, ...(error ? { landingError: error } : {}) };
}

/** The main server config: the template with IMMICH_URL filled in. */
export function renderServer(template: string, settings: Pick<Settings, 'immichUrl'>): string {
  return template.replaceAll('${IMMICH_URL}', settings.immichUrl);
}

/**
 * One location per plugin. They don't depend on the plugin's manifest, so a plugin that is down
 * when the loader starts still gets its requests once it is up.
 */
export function renderPluginLocations(plugins: PluginEntry[]): string {
  const blocks = plugins.map(
    (p, i) => `# ${p.name}
location = /${p.name} {
  return 301 /${p.name}/;
}
location ^~ /${p.name}/ {
  set $plugin_${i} ${p.url};
  proxy_pass $plugin_${i};
  include /etc/nginx/immich-plugins-proxy.conf;
}
`,
  );
  return `# Written by the immich-plugin-loader entrypoint from PLUGINS. Don't edit.\n${blocks.join('\n')}`;
}

// What makes a page of the landing directory part of Immich's installed app: the manifest (whose
// start_url is `/`), the icon iOS uses, and the tags Immich's pages get (nginx.conf.template).
// Browsers use the first manifest link, so a page that links its own still gets Immich's app.
const APP_TAGS =
  '<link rel="manifest" href="/manifest.json"><link rel="apple-touch-icon" sizes="180x180" href="/apple-icon-180.png">' +
  '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="apple-mobile-web-app-title" content="Immich">';

const LANDING_FILE_SETTINGS = `  add_header Cache-Control "no-cache" always;
  add_header X-Content-Type-Options nosniff always;
  sub_filter '</head>' '${APP_TAGS}</head>';
  sub_filter_once on;`;

/**
 * The locations for LANDING. `page`: `/` is <dir>/index.html, the directory's other files are at
 * /immich-plugins/landing/. On `/` a <base> right after `<head>` points relative links there (a
 * page written for its own directory keeps working); the directory's own address redirects to
 * `/`, so "back to the start" lands on one address. Pass `page` only when index.html exists.
 */
export function renderLanding(landing: Landing, dir: string): string {
  const head = '# Written by the immich-plugin-loader entrypoint from LANDING. Don\'t edit.\n';
  if (landing.kind === 'redirect') return `${head}location = / {\n  return 302 ${landing.url};\n}\n`;
  if (landing.kind === 'immich') return head;
  return `${head}location = / {
  root ${dir};
  try_files /index.html =404;
  sub_filter '<head>' '<head><base href="/immich-plugins/landing/">';
${LANDING_FILE_SETTINGS}
}
location = /immich-plugins/landing/ {
  return 302 /;
}
location ^~ /immich-plugins/landing/ {
  alias ${dir}/;
${LANDING_FILE_SETTINGS}
}
`;
}
