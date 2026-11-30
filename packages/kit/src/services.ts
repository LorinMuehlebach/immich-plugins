// /immich-plugins/plugins.json: what the loader knows about the installed plugins, and
// `serviceAvailable` for buttons that should hide while an optional service is down.
import { getJson, type FetchLike } from './immich.ts';
import type { PluginManifest } from './manifest.ts';

export const PLUGINS_JSON_URL = '/immich-plugins/plugins.json';

export type PluginStatus = 'ok' | 'unreachable' | 'invalid';

export interface ServiceState {
  name: string;
  optional: boolean;
  /** The health check answered 2xx at `checkedAt`. */
  ok: boolean;
}

export interface PluginState {
  name: string;
  status: PluginStatus;
  /** Why the plugin is `unreachable` or `invalid`. */
  error?: string;
  /** Present when `status` is `ok`. */
  manifest?: PluginManifest;
  services: ServiceState[];
  /** The running Immich isn't in the plugin's `immich` list (null: unknown). */
  immichUntested: boolean | null;
}

/** The file the loader writes (every 60 s). */
export interface PluginsFile {
  /** Immich's version as /api/server/version reports it, e.g. "3.4.0"; null when unknown. */
  immichVersion: string | null;
  checkedAt: string;
  plugins: PluginState[];
}

let cached: { at: number; value: Promise<PluginsFile | null> } | null = null;
const MAX_AGE_MS = 30_000;

/** The loader's plugins.json (cached for 30 s); null without a loader. */
export function loadPluginsFile(fetchImpl: FetchLike = fetch, now = Date.now()): Promise<PluginsFile | null> {
  if (!cached || now - cached.at > MAX_AGE_MS) cached = { at: now, value: getJson<PluginsFile>(fetchImpl, PLUGINS_JSON_URL) };
  return cached.value;
}

/** Forgets the cached plugins.json (tests). */
export function clearPluginsFileCache(): void {
  cached = null;
}

/**
 * Whether the loader saw `plugin`'s service `service` working at its last check. null when there
 * is no loader (standalone) or it doesn't list that service: check the service yourself then.
 */
export async function serviceAvailable(plugin: string, service: string, fetchImpl: FetchLike = fetch): Promise<boolean | null> {
  const file = await loadPluginsFile(fetchImpl);
  const s = file?.plugins?.find((p) => p.name === plugin)?.services?.find((x) => x.name === service);
  return s ? s.ok === true : null;
}
