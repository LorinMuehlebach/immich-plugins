import { describe, expect, it } from 'vitest';
import { parseLanding, parsePlugins, parseUpstream, readSettings, renderLanding, renderPluginLocations, renderServer } from './config.ts';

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

describe('parseLanding', () => {
  it('leaves / to Immich when unset', () => {
    expect(parseLanding(undefined)).toEqual({ landing: { kind: 'immich' } });
    expect(parseLanding(' ')).toEqual({ landing: { kind: 'immich' } });
    expect(parseLanding('immich')).toEqual({ landing: { kind: 'immich' } });
  });
  it('reads page and redirect targets', () => {
    expect(parseLanding('page')).toEqual({ landing: { kind: 'page' } });
    for (const url of ['/albums', '/immich-raw/', '/photos?x=1&y=2', 'https://home.example.com/', 'http://192.168.1.5:8080/start', 'https://example.com']) {
      expect(parseLanding(url)).toEqual({ landing: { kind: 'redirect', url } });
    }
  });
  it.each(['/', '//evil.example', '/\\evil', '/a b', '/a;return 200 x', '/$host', "/a'", '/a"', '/a{', '/a#b', 'albums', 'ftp://x', 'javascript:alert(1)', 'https://x/;'])('refuses %j and keeps Immich', (v) => {
    const r = parseLanding(v);
    expect(r.landing).toEqual({ kind: 'immich' });
    expect(r.error).toBeTruthy();
  });
});

describe('readSettings', () => {
  it('defaults IMMICH_URL and refuses a bad one', () => {
    expect(readSettings({}).immichUrl).toBe('http://immich-server:2283');
    expect(() => readSettings({ IMMICH_URL: 'immich-server:2283' })).toThrow(/IMMICH_URL/);
  });
  it('reads LANDING; a bad one is reported, not fatal', () => {
    expect(readSettings({}).landing).toEqual({ kind: 'immich' });
    expect(readSettings({ LANDING: '/albums' }).landing).toEqual({ kind: 'redirect', url: '/albums' });
    const bad = readSettings({ LANDING: 'nope' });
    expect(bad.landing).toEqual({ kind: 'immich' });
    expect(bad.landingError).toMatch(/LANDING/);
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
  it('writes nothing for / when it stays Immich\'s', () => {
    expect(renderLanding({ kind: 'immich' }, '/landing')).not.toContain('location');
  });
  it('redirects only / itself', () => {
    expect(renderLanding({ kind: 'redirect', url: '/albums' }, '/landing')).toContain('location = / {\n  return 302 /albums;\n}');
  });
  it('serves the page at / and its directory under /immich-plugins/landing/, as part of the app', () => {
    const conf = renderLanding({ kind: 'page' }, '/landing');
    expect(conf).toContain('location = / {\n  root /landing;\n  try_files /index.html =404;');
    expect(conf).toContain('location ^~ /immich-plugins/landing/ {\n  alias /landing/;');
    expect(conf.split('<link rel="manifest" href="/manifest.json">').length).toBe(3);
    expect(conf).toContain('apple-mobile-web-app-capable');
    expect(conf).not.toContain('loader.js');
    expect(conf).toContain(`location = / {\n  root /landing;\n  try_files /index.html =404;\n  sub_filter '<head>' '<head><base href="/immich-plugins/landing/">';`);
    expect(conf.split('<base').length).toBe(2);
    expect(conf).toContain('location = /immich-plugins/landing/ {\n  return 302 /;');
  });
});
