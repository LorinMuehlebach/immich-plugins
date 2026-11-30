import { describe, expect, it } from 'vitest';
import type { PluginState } from '@immich-frontend-plugins/kit/services';
import { pluginRow, pluginRows } from './view.ts';

const manifest = (name: string, extra = {}) => ({ manifestVersion: 1 as const, name, title: `T ${name}`, version: '1.2', immich: ['3.3', '3.4'], services: [], ...extra });

describe('pluginRow', () => {
  it('a running plugin', () => {
    const p: PluginState = { name: 'a', status: 'ok', manifest: manifest('a', { shortcut: { title: 'A', url: '?x' } }), services: [], immichUntested: false };
    expect(pluginRow(p, '3.4.0')).toEqual({ name: 'a', title: 'T a', version: '1.2', health: 'ok', status: 'Running', notes: [], services: [], openUrl: '/a/?x' });
  });
  it('warns for an untested Immich and an optional service that is down', () => {
    const p: PluginState = { name: 'a', status: 'ok', manifest: manifest('a'), services: [{ name: 'culler', optional: true, ok: false }], immichUntested: true };
    const row = pluginRow(p, '3.5.0');
    expect(row.health).toBe('warn');
    expect(row.notes[0]).toContain('Not tested with Immich 3.5.0 (tested with 3.3, 3.4)');
    expect(row.services).toEqual([{ name: 'culler', text: 'not running (optional: the plugin works without it)', health: 'warn' }]);
    expect(row.openUrl).toBe('/a/');
  });
  it('an error when a required service is down', () => {
    const p: PluginState = { name: 'a', status: 'ok', manifest: manifest('a'), services: [{ name: 'db', optional: false, ok: false }], immichUntested: false };
    expect(pluginRow(p, null)).toMatchObject({ health: 'error', status: 'Running, but a service it needs is down' });
  });
  it('unreachable and invalid plugins', () => {
    expect(pluginRow({ name: 'b', status: 'unreachable', error: 'not reachable (ENOTFOUND)', services: [], immichUntested: null }, null)).toMatchObject({
      title: 'b',
      health: 'error',
      status: 'Not reachable: not reachable (ENOTFOUND)',
      openUrl: null,
    });
    expect(pluginRow({ name: 'c', status: 'invalid', error: 'inject must be a path inside the plugin', services: [], immichUntested: null }, null).status).toBe(
      'Not loaded: inject must be a path inside the plugin',
    );
  });
});

describe('pluginRows', () => {
  it('sorts by title, and copes without a file', () => {
    expect(pluginRows(null)).toEqual([]);
    const rows = pluginRows({ immichVersion: '3.4.0', checkedAt: '', plugins: [{ name: 'z', status: 'ok', manifest: manifest('z'), services: [], immichUntested: false }, { name: 'b', status: 'unreachable', services: [], immichUntested: null }] });
    expect(rows.map((r) => r.name)).toEqual(['b', 'z']);
  });
});
