import { describe, expect, it } from 'vitest';
import type { Settings } from './config.ts';
import { changes, checkAll, type Fetch } from './status.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const manifest = (name: string, extra: object = {}) => ({ manifestVersion: 1, apiVersion: 1, name, title: name, version: '1.0.0', inject: 'inject.js', immich: ['3.4'], ...extra });

/** A fake network: url → response (or a thrown error). */
function network(routes: Record<string, () => Response>): Fetch {
  return async (url) => {
    const route = routes[url];
    if (!route) throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    return route();
  };
}

const settings: Settings = {
  immichUrl: 'http://immich:2283',
  landing: { kind: 'immich' },
  plugins: [
    { name: 'good', url: 'http://good' },
    { name: 'down', url: 'http://down' },
    { name: 'broken', url: 'http://broken' },
    { name: 'renamed', url: 'http://renamed' },
    { name: 'old', url: 'http://old' },
    { name: 'html', url: 'http://html' },
  ],
  errors: [{ entry: 'api=http://x', name: 'api', error: '"api" is reserved' }],
};

const routes: Record<string, () => Response> = {
  'http://immich:2283/api/server/version': () => json({ major: 3, minor: 4, patch: 0 }),
  'http://good/good/plugin.json': () =>
    json(
      manifest('good', {
        services: [
          { name: 'up', path: 'up/', health: 'up/health' },
          { name: 'off', path: 'off/', health: 'off/health', optional: true },
        ],
      }),
    ),
  'http://good/good/up/health': () => new Response('ok'),
  'http://good/good/off/health': () => new Response('bad gateway', { status: 502 }),
  'http://broken/broken/plugin.json': () => json({ ...manifest('broken'), inject: '/evil.js' }),
  'http://renamed/renamed/plugin.json': () => json(manifest('other')),
  'http://old/old/plugin.json': () => json(manifest('old', { immich: ['3.2'] })),
  'http://html/html/plugin.json': () => new Response('<html>', { status: 200 }),
};

describe('checkAll', () => {
  it('reports every plugin', async () => {
    const file = await checkAll(settings, network(routes), new Date('2026-11-30T12:00:00Z'));
    expect(file.immichVersion).toBe('3.4.0');
    expect(file.checkedAt).toBe('2026-11-30T12:00:00.000Z');
    const byName = Object.fromEntries(file.plugins.map((p) => [p.name, p]));
    expect(byName.good).toMatchObject({
      status: 'ok',
      immichUntested: false,
      services: [
        { name: 'up', optional: false, ok: true },
        { name: 'off', optional: true, ok: false },
      ],
    });
    expect(byName.good!.manifest!.version).toBe('1.0.0');
    expect(byName.down).toMatchObject({ status: 'unreachable', error: 'not reachable (ENOTFOUND)' });
    expect(byName.broken).toMatchObject({ status: 'invalid', error: 'inject must be a path inside the plugin' });
    expect(byName.renamed).toMatchObject({ status: 'invalid', error: expect.stringContaining('"other"') });
    expect(byName.old).toMatchObject({ status: 'ok', immichUntested: true });
    expect(byName.html).toMatchObject({ status: 'invalid', error: 'plugin.json is not JSON' });
    expect(byName.api).toMatchObject({ status: 'invalid', error: expect.stringContaining('reserved') });
    // Internal addresses stay inside the container.
    expect(JSON.stringify(file)).not.toContain('http://');
  });

  it('knows no Immich version when Immich does not answer', async () => {
    const file = await checkAll({ ...settings, plugins: settings.plugins.slice(0, 1), errors: [] }, network({ ...routes, 'http://immich:2283/api/server/version': () => json({}, 502) }));
    expect(file.immichVersion).toBeNull();
    expect(file.plugins[0]!.immichUntested).toBeNull();
  });
});

describe('changes', () => {
  it('lists only plugins whose state changed', async () => {
    const a = await checkAll(settings, network(routes));
    expect(changes(null, a)).toHaveLength(7);
    expect(changes(a, a)).toEqual([]);
    const b = await checkAll(settings, network({ ...routes, 'http://good/good/off/health': () => new Response('ok') }));
    expect(changes(a, b)).toEqual(['good: ok, 1.0.0, services: up up, off up']);
  });
});
