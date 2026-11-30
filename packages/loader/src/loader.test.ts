// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginState, PluginsFile } from '@immich-frontend-plugins/kit/services';
import { addScripts, injectScripts, load } from './loader.ts';

const plugin = (name: string, extra: Partial<PluginState> = {}, inject: string | null = 'inject.js'): PluginState => ({
  name,
  status: 'ok',
  services: [],
  immichUntested: false,
  manifest: { manifestVersion: 1, apiVersion: 1, name, title: name, version: '1.0 beta', immich: ['3.4'], services: [], ...(inject ? { inject } : {}) },
  ...extra,
});

const file = (plugins: PluginState[]): PluginsFile => ({ immichVersion: '3.4.0', checkedAt: '', plugins });

afterEach(() => {
  document.head.innerHTML = '';
  window.__immichPluginLoader = undefined;
  vi.restoreAllMocks();
});

describe('injectScripts', () => {
  it('takes each working plugin with a script, versioned', () => {
    expect(
      injectScripts(
        file([
          plugin('a'),
          plugin('b', { status: 'unreachable' }),
          plugin('c', {}, null),
          plugin('d', {}, 'js/inject.js?x=1'),
          plugin('e', { status: 'invalid', manifest: undefined }),
        ]),
      ),
    ).toEqual([
      { name: 'a', src: '/a/inject.js?v=1.0%20beta' },
      { name: 'd', src: '/d/js/inject.js?x=1&v=1.0%20beta' },
    ]);
    expect(injectScripts(null)).toEqual([]);
  });
  it('ignores a manifest that names another plugin', () => {
    expect(injectScripts(file([{ ...plugin('a'), name: 'b' }]))).toEqual([]);
  });
});

describe('addScripts', () => {
  it('adds one script per plugin, once', () => {
    addScripts([{ name: 'a', src: '/a/inject.js' }, { name: 'b', src: '/b/inject.js' }]);
    addScripts([{ name: 'a', src: '/a/inject.js' }]);
    const scripts = [...document.head.querySelectorAll('script')];
    expect(scripts.map((s) => s.getAttribute('src'))).toEqual(['/a/inject.js', '/b/inject.js']);
    expect(scripts.every((s) => s.async)).toBe(true);
  });
});

describe('load', () => {
  it('starts the runtime and adds the scripts from plugins.json', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(file([plugin('a')]))));
    await load(fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).toHaveBeenCalledWith('/immich-plugins/plugins.json', expect.objectContaining({ cache: 'no-cache' }));
    expect(window.__immichPluginLoader?.origin).toBe('loader');
    expect(document.head.querySelector('script')?.getAttribute('src')).toBe('/a/inject.js?v=1.0%20beta');
  });
  it('still starts the runtime when plugins.json is missing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await load((async () => new Response('', { status: 404 })) as unknown as typeof fetch);
    expect(window.__immichPluginLoader).toBeDefined();
    expect(document.head.querySelector('script')).toBeNull();
    expect(error).toHaveBeenCalled();
  });
});
