import { describe, expect, it } from 'vitest';
import { isExcludedPath, isSafeReturnPath, pageContext, parseViewerRoute, withParams } from './routes.ts';

const A = '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0';
const B = '11111111-2222-3333-4444-555555555555';

describe('parseViewerRoute', () => {
  it('reads the asset from the timeline viewer', () => {
    expect(parseViewerRoute(`/photos/${A}`)).toEqual({ assetId: A, context: 'timeline' });
  });
  it('lower-cases ids and keeps album and person context', () => {
    expect(parseViewerRoute(`/albums/${B}/photos/${A.toUpperCase()}`)).toEqual({ assetId: A, context: `album:${B}` });
    expect(parseViewerRoute(`/people/${B}/photos/${A}`)).toEqual({ assetId: A, context: `person:${B}` });
  });
  it('ignores shared links, trash and the locked folder', () => {
    expect(parseViewerRoute(`/share/xyz/photos/${A}`)).toBeNull();
    expect(parseViewerRoute(`/trash/photos/${A}`)).toBeNull();
    expect(parseViewerRoute(`/locked/photos/${A}`)).toBeNull();
    expect(isExcludedPath('/s/abc')).toBe(true);
    expect(isExcludedPath('/trash')).toBe(true);
    expect(isExcludedPath('/photos')).toBe(false);
    expect(isExcludedPath('/sharing')).toBe(false);
  });
  it('works on the other viewer routes', () => {
    for (const prefix of ['/favorites', '/archive', '/search', '/folders', '/map', '/recently-added', '/utilities/duplicates', '/tags']) {
      expect(parseViewerRoute(`${prefix}/photos/${A}`)?.assetId).toBe(A);
    }
    expect(parseViewerRoute(`/partners/${B}/photos/${A}`)?.assetId).toBe(A);
    expect(parseViewerRoute(`/memories/${B}/photos/${A}`)?.assetId).toBe(A);
  });
  it('is null away from the viewer', () => {
    expect(parseViewerRoute('/photos')).toBeNull();
    expect(parseViewerRoute(`/albums/${B}`)).toBeNull();
    expect(parseViewerRoute('/photos/not-a-uuid')).toBeNull();
    expect(parseViewerRoute(`/photos/${A}x`)).toBeNull();
  });
});

describe('pageContext', () => {
  it('names album, person or timeline', () => {
    expect(pageContext(`/albums/${B}`)).toBe(`album:${B}`);
    expect(pageContext(`/people/${B}/photos`)).toBe(`person:${B}`);
    expect(pageContext('/search')).toBe('timeline');
  });
});

describe('isSafeReturnPath', () => {
  it('accepts same-origin paths only', () => {
    expect(isSafeReturnPath('/photos')).toBe(true);
    expect(isSafeReturnPath('//evil.example')).toBe(false);
    expect(isSafeReturnPath('/\\evil.example')).toBe(false);
    expect(isSafeReturnPath('https://evil.example')).toBe(false);
    expect(isSafeReturnPath('photos')).toBe(false);
  });
});

describe('withParams', () => {
  it('appends to a base with or without a query, skipping empty values', () => {
    expect(withParams('/immich-video/', { asset: A, copy: null })).toBe(`/immich-video/?asset=${A}`);
    expect(withParams('/x?a=1', { b: '2' })).toBe('/x?a=1&b=2');
    expect(withParams('/x', {})).toBe('/x');
  });
});
