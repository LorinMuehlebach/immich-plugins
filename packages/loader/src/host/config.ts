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

export interface Settings {
  immichUrl: string;
  plugins: PluginEntry[];
  errors: EntryError[];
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

export function readSettings(env: Record<string, string | undefined>): Settings {
  const immichUrl = parseUpstream(env.IMMICH_URL ?? 'http://immich-server:2283');
  if (!immichUrl) throw new Error(`IMMICH_URL must look like http://immich-server:2283, not ${JSON.stringify(env.IMMICH_URL)}`);
  return { immichUrl, ...parsePlugins(env.PLUGINS) };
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
