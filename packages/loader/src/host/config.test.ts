import { describe, expect, it } from 'vitest';
import { parsePlugins, parseUpstream, readSettings, renderPluginLocations, renderServer } from './config.ts';

describe('parseUpstream', () => {
  it('accepts plain upstreams and drops a trailing slash', () => {
    expect(parseUpstream('http://immich-raw:80')).toBe('http://immich-raw:80');
    expect(parseUpstream(' http://immich-raw/ ')).toBe('http://immich-raw');
    expect(parseUpstream('https://10.0.0.5:8443')).toBe('https://10.0.0.5:8443');
    expect(parseUpstream('http://[fd00::1]:80')).toBe('http://[fd00::1]:80');
  });
  it.each(['immich-raw:80', 'http://x/path', 'http://x:80/;', 'ftp://x', 'http://x:0', 'http://x:70000', 'http://a b', 'http://x;return 200', 'http://-x', ''])('refuses %j', (v) => {
    expect(parseUpstream(v)).toBeNull();
  });
});

describe('parsePlugins', () => {
  it('reads name=url entries separated by commas, spaces or newlines', () => {
    expect(parsePlugins('immich-raw=http://immich-raw:80, immich-video=http://immich-video:80\n x=http://x')).toEqual({
      plugins: [
        { name: 'immich-raw', url: 'http://immich-raw:80' },
        { name: 'immich-video', url: 'http://immich-video:80' },
        { name: 'x', url: 'http://x' },
      ],
      errors: [],
    });
    expect(parsePlugins(undefined)).toEqual({ plugins: [], errors: [] });
  });
  it('reports bad entries and keeps the good ones', () => {
    const { plugins, errors } = parsePlugins('ok=http://ok:80,api=http://x,Bad=http://x,ok=http://other,nourl,y=http://y/path,immich-plugins=http://x');
    expect(plugins).toEqual([{ name: 'ok', url: 'http://ok:80' }]);
    expect(errors.map((e) => [e.name, e.error])).toEqual([
      ['api', expect.stringContaining('reserved')],
      ['Bad', expect.stringContaining('must match')],
      ['ok', expect.stringContaining('twice')],
      ['nourl', 'expected name=url'],
      ['y', expect.stringContaining('no path')],
      ['immich-plugins', expect.stringContaining('reserved')],
    ]);
  });
});

describe('readSettings', () => {
  it('defaults IMMICH_URL and refuses a bad one', () => {
    expect(readSettings({}).immichUrl).toBe('http://immich-server:2283');
    expect(() => readSettings({ IMMICH_URL: 'immich-server:2283' })).toThrow(/IMMICH_URL/);
  });
});

describe('nginx config', () => {
  it('fills in IMMICH_URL', () => {
    expect(renderServer('set $immich ${IMMICH_URL};', { immichUrl: 'http://immich:2283' })).toBe('set $immich http://immich:2283;');
  });
  it('writes one location per plugin, with its own variable', () => {
    const conf = renderPluginLocations([
      { name: 'immich-raw', url: 'http://immich-raw:80' },
      { name: 'b', url: 'http://b' },
    ]);
    expect(conf).toContain('location ^~ /immich-raw/ {\n  set $plugin_0 http://immich-raw:80;\n  proxy_pass $plugin_0;');
    expect(conf).toContain('location = /immich-raw {\n  return 301 /immich-raw/;');
    expect(conf).toContain('set $plugin_1 http://b;');
    expect(renderPluginLocations([])).not.toContain('location');
  });
});
