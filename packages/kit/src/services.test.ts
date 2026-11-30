import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearPluginsFileCache, loadPluginsFile, serviceAvailable, type PluginsFile } from './services.ts';

const file: PluginsFile = {
  immichVersion: '3.4.0',
  checkedAt: '2026-11-30T12:00:00Z',
  plugins: [
    {
      name: 'immich-raw',
      status: 'ok',
      services: [
        { name: 'culler', optional: true, ok: false },
        { name: 'other', optional: false, ok: true },
      ],
      immichUntested: false,
    },
  ],
};

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => clearPluginsFileCache());

describe('serviceAvailable', () => {
  it('reads the loader\'s last health check', async () => {
    const fetchImpl = vi.fn(() => json(file));
    expect(await serviceAvailable('immich-raw', 'culler', fetchImpl)).toBe(false);
    expect(await serviceAvailable('immich-raw', 'other', fetchImpl)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith('/immich-plugins/plugins.json', expect.anything());
  });
  it('is null for unknown services and without a loader', async () => {
    expect(await serviceAvailable('immich-raw', 'nope', () => json(file))).toBeNull();
    clearPluginsFileCache();
    expect(await serviceAvailable('immich-raw', 'culler', () => json({}, 404))).toBeNull();
  });
});

describe('loadPluginsFile', () => {
  it('asks again after 30 s', async () => {
    const fetchImpl = vi.fn(() => json(file));
    await loadPluginsFile(fetchImpl, 0);
    await loadPluginsFile(fetchImpl, 29_000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await loadPluginsFile(fetchImpl, 31_000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
