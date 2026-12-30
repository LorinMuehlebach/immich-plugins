// Immich's web app manifest (/manifest.json) with the plugins' shortcuts added: a long press on
// the installed app's icon (or a right click in the dock) lists them. Everything else stays as
// Immich sends it, so it is still Immich's app, not a second one (docs/architecture.md, decision 7).
import type { PluginState } from '@immich-frontend-plugins/kit/services';
import type { Fetch } from './status.ts';

interface Shortcut {
  name: string;
  url: string;
  [key: string]: unknown;
}

/** Immich's manifest with one shortcut per working plugin that declares one; null when it isn't a manifest. */
export function withPluginShortcuts(immich: unknown, plugins: PluginState[]): Record<string, unknown> | null {
  if (!immich || typeof immich !== 'object' || Array.isArray(immich)) return null;
  const manifest = { ...(immich as Record<string, unknown>) };
  const existing = Array.isArray(manifest.shortcuts) ? (manifest.shortcuts as Shortcut[]) : [];
  const urls = new Set(existing.map((s) => s?.url));
  const added: Shortcut[] = [];
  for (const p of plugins) {
    const shortcut = p.status === 'ok' && p.manifest?.name === p.name ? p.manifest.shortcut : undefined;
    if (!shortcut) continue;
    const url = `/${p.name}/${shortcut.url}`;
    if (urls.has(url)) continue;
    urls.add(url);
    added.push({ name: shortcut.title, url });
  }
  manifest.shortcuts = [...existing, ...added];
  return manifest;
}

/** Immich's own manifest, or null when Immich doesn't answer with one. */
export async function immichManifest(fetchImpl: Fetch, immichUrl: string): Promise<unknown> {
  try {
    const res = await fetchImpl(`${immichUrl}/manifest.json`, { signal: AbortSignal.timeout(5000), headers: { Accept: 'application/manifest+json, application/json' } });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
