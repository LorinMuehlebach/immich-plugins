import { describe, expect, it } from 'vitest';
import { RESERVED_NAMES, checkManifest, injectUrl, isRelativePath, isValidPluginName, parseManifest, pluginPath, supportsImmich } from './manifest.ts';

const valid = { manifestVersion: 1, apiVersion: 1, name: 'immich-video', title: 'Video editor', version: '0.1.0', inject: 'inject.js', immich: ['3.4'] };

const full = {
  ...valid,
  name: 'immich-raw',
  services: [{ name: 'culler', path: 'culler/', health: 'culler/api/v1/health', optional: true }],
  shortcut: { title: 'RAW editor', url: '' },
};

describe('parseManifest', () => {
  it('accepts a valid manifest', () => {
    const m = parseManifest(valid);
    expect(m).toEqual({ ...valid, services: [] });
    expect(injectUrl(m!)).toBe('/immich-video/inject.js');
  });
  it('accepts services and a shortcut', () => {
    expect(parseManifest(full)).toEqual(full);
    expect(parseManifest({ ...full, services: [{ name: 'x', path: 'x/', health: 'x/health' }] })?.services).toEqual([
      { name: 'x', path: 'x/', health: 'x/health', optional: false },
    ]);
    expect(parseManifest({ ...full, shortcut: { title: ' Export ', url: '?export' } })?.shortcut).toEqual({ title: 'Export', url: '?export' });
  });
  it('allows a plugin without buttons, and then no apiVersion', () => {
    const { inject: _, apiVersion: __, ...rest } = valid;
    const m = parseManifest(rest);
    expect(m).not.toBeNull();
    expect(m!.apiVersion).toBeUndefined();
    expect(injectUrl(m!)).toBeNull();
  });
  it('trims title and version and drops unknown fields', () => {
    expect(parseManifest({ ...valid, title: ' Video ', version: ' 1.0 ', extra: 1 })).toEqual({ ...valid, title: 'Video', version: '1.0', services: [] });
  });

  it.each([
    ['not an object', 'x'],
    ['an array', []],
    ['an unknown manifestVersion', { ...valid, manifestVersion: 2 }],
    ['a missing manifestVersion', { ...valid, manifestVersion: undefined }],
    ['a path in the name', { ...valid, name: '../x' }],
    ['an upper-case name', { ...valid, name: 'Video' }],
    ['a name starting with "-"', { ...valid, name: '-video' }],
    ['a name with a dot', { ...valid, name: 'a.b' }],
    ['a 64-character name', { ...valid, name: 'a'.repeat(64) }],
    ['the loader\'s own name', { ...valid, name: 'immich-plugins' }],
    ['an Immich path as name', { ...valid, name: 'api' }],
    ['another Immich path as name', { ...valid, name: 'photos' }],
    ['an empty title', { ...valid, title: ' ' }],
    ['no version', { ...valid, version: undefined }],
    ['an absolute inject', { ...valid, inject: '/evil.js' }],
    ['a remote inject', { ...valid, inject: 'https://evil.example/x.js' }],
    ['a protocol-relative inject', { ...valid, inject: '//evil.example/x.js' }],
    ['a parent inject', { ...valid, inject: 'a/../../x.js' }],
    ['an encoded parent inject', { ...valid, inject: '%2e%2E/x.js' }],
    ['a backslash inject', { ...valid, inject: 'a\\x.js' }],
    ['inject without apiVersion', { ...valid, apiVersion: undefined }],
    ['a newer apiVersion', { ...valid, apiVersion: 2 }],
    ['a fractional apiVersion', { ...valid, apiVersion: 1.5 }],
    ['an immich major only', { ...valid, immich: ['3'] }],
    ['immich not a list', { ...valid, immich: '3.4' }],
    ['services not a list', { ...full, services: {} }],
    ['a service with a bad name', { ...full, services: [{ ...full.services[0], name: 'Culler' }] }],
    ['a service listed twice', { ...full, services: [full.services[0], full.services[0]] }],
    ['an absolute service path', { ...full, services: [{ ...full.services[0], path: '/culler/' }] }],
    ['a remote health check', { ...full, services: [{ ...full.services[0], health: 'http://x/health' }] }],
    ['a parent health check', { ...full, services: [{ ...full.services[0], health: '../health' }] }],
    ['optional not a boolean', { ...full, services: [{ ...full.services[0], optional: 'yes' }] }],
    ['a shortcut without title', { ...full, shortcut: { url: '' } }],
    ['an absolute shortcut url', { ...full, shortcut: { title: 'x', url: '/x' } }],
    ['a remote shortcut url', { ...full, shortcut: { title: 'x', url: 'javascript:alert(1)' } }],
  ])('rejects %s', (_, value) => {
    const result = checkManifest(value);
    expect(result.ok).toBe(false);
    expect(parseManifest(value)).toBeNull();
  });

  it('says why', () => {
    expect(checkManifest({ ...valid, apiVersion: 2 })).toEqual({ ok: false, error: expect.stringContaining('newer loader') });
    expect(checkManifest({ ...valid, name: 'trash' })).toEqual({ ok: false, error: 'name "trash" is reserved' });
  });
});

describe('names and paths', () => {
  it('knows valid and reserved names', () => {
    expect(isValidPluginName('immich-raw')).toBe(true);
    expect(isValidPluginName('0x')).toBe(true);
    for (const n of RESERVED_NAMES) expect(isValidPluginName(n)).toBe(false);
    expect(isValidPluginName(3)).toBe(false);
  });
  it('keeps paths inside the plugin, queries allowed', () => {
    expect(isRelativePath('inject.js')).toBe(true);
    expect(isRelativePath('a/b/c.js?v=1')).toBe(true);
    expect(isRelativePath('?export')).toBe(true);
    expect(isRelativePath('x?next=../y')).toBe(true);
    expect(isRelativePath('')).toBe(false);
    expect(isRelativePath('a/..')).toBe(false);
  });
  it('builds absolute plugin paths', () => {
    expect(pluginPath(full, 'culler/api/v1/health')).toBe('/immich-raw/culler/api/v1/health');
  });
});

describe('supportsImmich', () => {
  it('compares major.minor', () => {
    expect(supportsImmich({ immich: ['3.3', '3.4'] }, 'v3.4.1')).toBe(true);
    expect(supportsImmich({ immich: ['3.3', '3.4'] }, '3.5.0')).toBe(false);
    expect(supportsImmich({ immich: ['3.4'] }, '3.40.0')).toBe(false);
    expect(supportsImmich({ immich: ['3.4'] }, null)).toBeNull();
    expect(supportsImmich({ immich: ['3.4'] }, 'dev')).toBeNull();
  });
});
