// plugins.json as rows for the status page.
import type { PluginState, PluginsFile } from '@immich-frontend-plugins/kit/services';

export type Health = 'ok' | 'warn' | 'error';

export interface ServiceRow {
  name: string;
  text: string;
  health: Health;
}

export interface PluginRow {
  name: string;
  title: string;
  version: string;
  health: Health;
  status: string;
  notes: string[];
  services: ServiceRow[];
  /** The plugin's start page (its shortcut, else /<name>/), when it is running. */
  openUrl: string | null;
}

export function pluginRow(p: PluginState, immichVersion: string | null): PluginRow {
  const m = p.status === 'ok' ? p.manifest : undefined;
  const services: ServiceRow[] = p.services.map((s) => ({
    name: s.name,
    text: s.ok ? 'running' : s.optional ? 'not running (optional: the plugin works without it)' : 'not running',
    health: s.ok ? 'ok' : s.optional ? 'warn' : 'error',
  }));
  const notes: string[] = [];
  if (m && p.immichUntested && immichVersion) notes.push(`Not tested with Immich ${immichVersion} (tested with ${m.immich.join(', ')}). It may still work.`);
  let health: Health;
  let status: string;
  if (p.status === 'ok') {
    const requiredDown = services.some((s) => s.health === 'error');
    health = requiredDown ? 'error' : p.immichUntested || services.some((s) => s.health === 'warn') ? 'warn' : 'ok';
    status = requiredDown ? 'Running, but a service it needs is down' : 'Running';
  } else {
    health = 'error';
    status = `${p.status === 'unreachable' ? 'Not reachable' : 'Not loaded'}${p.error ? `: ${p.error}` : ''}`;
  }
  return {
    name: p.name,
    title: m?.title ?? p.name,
    version: m?.version ?? '',
    health,
    status,
    notes,
    services,
    openUrl: m ? `/${p.name}/${m.shortcut?.url ?? ''}` : null,
  };
}

export function pluginRows(file: PluginsFile | null): PluginRow[] {
  return (file?.plugins ?? []).map((p) => pluginRow(p, file?.immichVersion ?? null)).sort((a, b) => a.title.localeCompare(b.title));
}
