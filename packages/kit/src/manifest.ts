// The manifest every Immich frontend plugin serves at /<name>/plugin.json. The loader reads it to
// load the plugin's script, check its services and fill the status page.
// The rules are in docs/plugin-contract.md ("The manifest"); this file checks all of them.

export const MANIFEST_VERSION = 1;
/** The `registerPlugin` API versions this kit's runtime understands. */
export const SUPPORTED_API_VERSIONS: readonly number[] = [1];

export interface PluginService {
  /** Unique within the plugin, same rules as a plugin name. */
  name: string;
  /** Where the plugin routes the service, relative to /<name>/. */
  path: string;
  /** Answers 2xx when the service works, relative to /<name>/. */
  health: string;
  /** The plugin works without it: shown as "not running" instead of the plugin as broken. */
  optional: boolean;
}

export interface PluginShortcut {
  title: string;
  /** Relative to /<name>/; "" is the plugin's start page. */
  url: string;
}

export interface PluginManifest {
  manifestVersion: 1;
  /** The `registerPlugin` API version `inject` was built for (set whenever `inject` is). */
  apiVersion?: number;
  /** URL-safe name; the plugin is served under /<name>/. */
  name: string;
  /** Human-readable name. */
  title: string;
  version: string;
  /** Script added to Immich's pages, relative to /<name>/ (omit for a plugin without buttons). */
  inject?: string;
  /** Immich versions the plugin was tested with, as major.minor like "3.4". */
  immich: string[];
  services: PluginService[];
  shortcut?: PluginShortcut;
}

export const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const MAJOR_MINOR = /^\d+\.\d+$/;

/**
 * Names a plugin can't take: the loader's own path and Immich's top-level paths (Immich 3.4.0, the
 * same in 4.0.1:
 * web/src/routes, web/static, the server's /api). Names with a dot (favicon.ico, manifest.json)
 * are already refused by the name rule.
 */
export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  'immich-plugins',
  'api',
  '_app',
  'admin',
  'albums',
  'archive',
  'auth',
  'buy',
  'explore',
  'favorites',
  'folders',
  'link',
  'locked',
  'maintenance',
  'map',
  'memories',
  'memory',
  'partners',
  'people',
  'photos',
  'places',
  'recently-added',
  's',
  'search',
  'share',
  'shared-links',
  'sharing',
  'tags',
  'trash',
  'user-settings',
  'utilities',
  'workflows',
]);

/** Whether `name` can be a plugin's name (and so its URL path). */
export function isValidPluginName(name: unknown): name is string {
  return typeof name === 'string' && NAME.test(name) && !RESERVED_NAMES.has(name);
}

export type ManifestCheck = { ok: true; manifest: PluginManifest } | { ok: false; error: string };

const fail = (error: string): ManifestCheck => ({ ok: false, error });

/** Checks a manifest and says what is wrong with it (for the status page). */
export function checkManifest(value: unknown): ManifestCheck {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('not a JSON object');
  const o = value as Record<string, unknown>;
  if (o.manifestVersion !== MANIFEST_VERSION) return fail(`unknown manifestVersion ${JSON.stringify(o.manifestVersion)} (this loader knows ${MANIFEST_VERSION})`);
  if (typeof o.name !== 'string' || !NAME.test(o.name)) return fail('name must match ^[a-z0-9][a-z0-9-]{0,62}$');
  if (RESERVED_NAMES.has(o.name)) return fail(`name "${o.name}" is reserved`);
  if (typeof o.title !== 'string' || !o.title.trim()) return fail('title is missing');
  if (typeof o.version !== 'string' || !o.version.trim()) return fail('version is missing');
  if (o.inject !== undefined && (typeof o.inject !== 'string' || !isRelativePath(o.inject))) return fail('inject must be a path inside the plugin');
  if (o.apiVersion !== undefined && !(Number.isInteger(o.apiVersion) && (o.apiVersion as number) >= 1)) return fail('apiVersion must be a positive integer');
  if (o.inject !== undefined && o.apiVersion === undefined) return fail('apiVersion is required with inject');
  if (o.apiVersion !== undefined && !SUPPORTED_API_VERSIONS.includes(o.apiVersion as number))
    return fail(`apiVersion ${o.apiVersion as number} needs a newer loader (this one supports ${SUPPORTED_API_VERSIONS.join(', ')})`);
  if (!Array.isArray(o.immich) || !o.immich.every((v) => typeof v === 'string' && MAJOR_MINOR.test(v))) return fail('immich must be a list of major.minor versions');

  const services: PluginService[] = [];
  if (o.services !== undefined) {
    if (!Array.isArray(o.services)) return fail('services must be a list');
    for (const [i, s] of o.services.entries()) {
      if (!s || typeof s !== 'object') return fail(`services[${i}] is not an object`);
      const { name, path, health, optional } = s as Record<string, unknown>;
      if (typeof name !== 'string' || !NAME.test(name)) return fail(`services[${i}].name must match ^[a-z0-9][a-z0-9-]{0,62}$`);
      if (services.some((x) => x.name === name)) return fail(`service "${name}" is listed twice`);
      if (typeof path !== 'string' || !isRelativePath(path)) return fail(`services[${i}].path must be a path inside the plugin`);
      if (typeof health !== 'string' || !isRelativePath(health)) return fail(`services[${i}].health must be a path inside the plugin`);
      if (optional !== undefined && typeof optional !== 'boolean') return fail(`services[${i}].optional must be true or false`);
      services.push({ name, path, health, optional: optional === true });
    }
  }

  let shortcut: PluginShortcut | undefined;
  if (o.shortcut !== undefined) {
    const s = o.shortcut as Record<string, unknown> | null;
    if (!s || typeof s !== 'object') return fail('shortcut must be an object');
    if (typeof s.title !== 'string' || !s.title.trim()) return fail('shortcut.title is missing');
    if (typeof s.url !== 'string' || (s.url !== '' && !isRelativePath(s.url))) return fail('shortcut.url must be "" or a path inside the plugin');
    shortcut = { title: s.title.trim(), url: s.url };
  }

  return {
    ok: true,
    manifest: {
      manifestVersion: MANIFEST_VERSION,
      ...(o.apiVersion !== undefined ? { apiVersion: o.apiVersion as number } : {}),
      name: o.name,
      title: o.title.trim(),
      version: o.version.trim(),
      ...(o.inject !== undefined ? { inject: o.inject } : {}),
      immich: [...(o.immich as string[])],
      services,
      ...(shortcut ? { shortcut } : {}),
    },
  };
}

/** Checks a manifest; null when it isn't a valid one. */
export function parseManifest(value: unknown): PluginManifest | null {
  const result = checkManifest(value);
  return result.ok ? result.manifest : null;
}

/** A path inside the plugin's own folder: not empty, no scheme, no leading slash, no "..", no backslash. */
export function isRelativePath(p: string): boolean {
  if (!p || p.startsWith('/') || p.includes('\\') || /^[a-z][a-z0-9+.-]*:/i.test(p)) return false;
  // URL parsers also treat %2e as a dot, so "%2e%2e" climbs like "..".
  const pathPart = p.split(/[?#]/)[0]!;
  return !pathPart.split('/').some((seg) => /^(?:\.|%2e){2}$/i.test(seg));
}

/** Where a plugin's injected script is served. */
export function injectUrl(manifest: PluginManifest): string | null {
  return manifest.inject ? `/${manifest.name}/${manifest.inject}` : null;
}

/** A path of the plugin (a service path, health check or shortcut url) as an absolute path. */
export function pluginPath(manifest: Pick<PluginManifest, 'name'>, relative: string): string {
  return `/${manifest.name}/${relative}`;
}

/** Whether the running Immich (e.g. "v3.4.1" or "3.4.1") is one the plugin was tested with; null when unknown. */
export function supportsImmich(manifest: Pick<PluginManifest, 'immich'>, immichVersion: string | null | undefined): boolean | null {
  const m = immichVersion ? /^v?(\d+)\.(\d+)/.exec(immichVersion) : null;
  if (!m) return null;
  return manifest.immich.includes(`${m[1]}.${m[2]}`);
}
