import { describe, expect, it } from 'vitest';
import type { PluginState } from '@immich-frontend-plugins/kit/services';
import { immichManifest, withPluginShortcuts } from './manifest.ts';

// Immich 3.4.0's web/static/manifest.json, cut down.
const immich = {
  name: 'Immich',
  display: 'standalone',
  start_url: '/',
  icons: [{ src: 'manifest-icon-192.maskable.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }],
  shortcuts: [
    { name: 'Photos', url: '/photos' },
    { name: 'Albums', url: '/albums' },
    { name: 'Map', url: '/map' },
  ],
};

const plugin = (name: string, shortcut: { title: string; url: string } | undefined, status: PluginState['status'] = 'ok'): PluginState => ({
  name,
  status,
  services: [],
  immichUntested: false,
  manifest: { manifestVersion: 1, name, title: name, version: '1', immich: ['3.4'], services: [], ...(shortcut ? { shortcut } : {}) },
});

describe('withPluginShortcuts', () => {
  it("adds working plugins' shortcuts after Immich's and leaves the rest alone", () => {
    const merged = withPluginShortcuts(immich, [
      plugin('immich-raw', { title: 'RAW editor', url: '' }),
      plugin('immich-video', { title: 'Video editor', url: '?new' }),
      plugin('no-shortcut', undefined),
      plugin('down', { title: 'Down', url: '' }, 'unreachable'),
    ]);
    expect(merged).toEqual({
      ...immich,
      shortcuts: [...immich.shortcuts, { name: 'RAW editor', url: '/immich-raw/' }, { name: 'Video editor', url: '/immich-video/?new' }],
    });
    expect(immich.shortcuts).toHaveLength(3); // not changed in place
  });
  it('works without shortcuts of its own, and refuses what is not a manifest', () => {
    expect(withPluginShortcuts({ name: 'Immich' }, [plugin('p', { title: 'P', url: '' })])).toEqual({ name: 'Immich', shortcuts: [{ name: 'P', url: '/p/' }] });
    expect(withPluginShortcuts(null, [])).toBeNull();
    expect(withPluginShortcuts([1], [])).toBeNull();
  });
});

describe('immichManifest', () => {
  it("reads Immich's manifest, or null", async () => {
    expect(await immichManifest(async () => new Response(JSON.stringify(immich)), 'http://immich')).toEqual(immich);
    expect(await immichManifest(async () => new Response('', { status: 404 }), 'http://immich')).toBeNull();
    expect(await immichManifest(async () => { throw new TypeError('fetch failed'); }, 'http://immich')).toBeNull();
  });
});
