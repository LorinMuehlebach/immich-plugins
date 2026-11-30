// /immich-plugins/plugins.json: each configured plugin's manifest, status and services, checked
// every 60 s from inside the container.
import { checkManifest, pluginPath, supportsImmich } from '@immich-frontend-plugins/kit/manifest';
import type { PluginState, PluginsFile, ServiceState } from '@immich-frontend-plugins/kit/services';
import type { Settings } from './config.ts';

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 5000;

async function get(fetchImpl: Fetch, url: string): Promise<Response> {
  return fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' }, redirect: 'manual' });
}

/** Immich's version ("3.4.0"), or null when Immich doesn't answer. */
export async function immichVersion(fetchImpl: Fetch, immichUrl: string): Promise<string | null> {
  try {
    const res = await get(fetchImpl, `${immichUrl}/api/server/version`);
    if (!res.ok) return null;
    const v = (await res.json()) as { major?: unknown; minor?: unknown; patch?: unknown };
    return [v.major, v.minor, v.patch].every((n) => Number.isInteger(n)) ? `${v.major as number}.${v.minor as number}.${v.patch as number}` : null;
  } catch {
    return null;
  }
}

/** A short reason without addresses: plugins.json is readable by every Immich user. */
function describe(err: unknown): string {
  if (err instanceof Error && err.name === 'TimeoutError') return 'no answer within 5 s';
  const code = (err as { cause?: { code?: unknown } } | null)?.cause?.code;
  return typeof code === 'string' && /^[A-Z_]+$/.test(code) ? `not reachable (${code})` : 'not reachable';
}

async function checkPlugin(fetchImpl: Fetch, name: string, url: string, immich: string | null): Promise<PluginState> {
  const base: PluginState = { name, status: 'unreachable', services: [], immichUntested: null };
  let body: unknown;
  try {
    const res = await get(fetchImpl, `${url}/${name}/plugin.json`);
    if (!res.ok) return { ...base, error: `plugin.json: HTTP ${res.status}` };
    try {
      body = await res.json();
    } catch {
      return { ...base, status: 'invalid', error: 'plugin.json is not JSON' };
    }
  } catch (err) {
    return { ...base, error: describe(err) };
  }
  const check = checkManifest(body);
  if (!check.ok) return { ...base, status: 'invalid', error: check.error };
  const manifest = check.manifest;
  if (manifest.name !== name) return { ...base, status: 'invalid', error: `plugin.json names "${manifest.name}", PLUGINS names "${name}"` };
  const services = await Promise.all(
    manifest.services.map(async (s): Promise<ServiceState> => {
      try {
        const res = await get(fetchImpl, `${url}${pluginPath(manifest, s.health)}`);
        await res.body?.cancel();
        return { name: s.name, optional: s.optional, ok: res.status >= 200 && res.status < 300 };
      } catch {
        return { name: s.name, optional: s.optional, ok: false };
      }
    }),
  );
  const supported = supportsImmich(manifest, immich);
  return { name, status: 'ok', manifest, services, immichUntested: supported === null ? null : !supported };
}

/** Checks every configured plugin (in parallel) and Immich's version. */
export async function checkAll(settings: Settings, fetchImpl: Fetch = fetch, now = new Date()): Promise<PluginsFile> {
  const immich = await immichVersion(fetchImpl, settings.immichUrl);
  const plugins = await Promise.all(settings.plugins.map((p) => checkPlugin(fetchImpl, p.name, p.url, immich)));
  for (const e of settings.errors) plugins.push({ name: e.name, status: 'invalid', error: `PLUGINS: ${e.error}`, services: [], immichUntested: null });
  return { immichVersion: immich, checkedAt: now.toISOString(), plugins };
}

/** One line per plugin whose state changed since `before` (for the container log). */
export function changes(before: PluginsFile | null, after: PluginsFile): string[] {
  const summary = (p: PluginState) =>
    p.status === 'ok'
      ? `ok, ${p.manifest!.version}${p.services.length ? `, services: ${p.services.map((s) => `${s.name} ${s.ok ? 'up' : 'down'}`).join(', ')}` : ''}${p.immichUntested ? `, not tested with Immich ${after.immichVersion}` : ''}`
      : `${p.status}: ${p.error ?? ''}`;
  const old = new Map(before?.plugins.map((p) => [p.name, summary(p)]));
  return after.plugins.map((p) => [p.name, summary(p)] as const).filter(([name, s]) => old.get(name) !== s).map(([name, s]) => `${name}: ${s}`);
}
