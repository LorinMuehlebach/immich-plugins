// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { selectionControlBar, thumbnail } from './fixtures/immich-3.4.ts';
import { captureSelectedIds, idsFromDownloadBody, installDownloadCatcher, selectedCount, selectionBar, visibleSelectedIds } from './selection.ts';

const A = '1801b1cb-a19e-4e11-95f0-1324647e05c2';
const B = '5f545228-f581-46fa-aa2d-b117d3cd4047';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('idsFromDownloadBody', () => {
  it('reads the ids Immich posts to /api/download/info', () => {
    expect(idsFromDownloadBody(JSON.stringify({ assetIds: [A, A.toUpperCase(), 'x'] }))).toEqual([A, A]);
  });
  it('ignores other bodies', () => {
    expect(idsFromDownloadBody('{"albumId":"x"}')).toBeNull();
    expect(idsFromDownloadBody('not json')).toBeNull();
    expect(idsFromDownloadBody(undefined)).toBeNull();
  });
});

describe('Immich 3.4 selection toolbar', () => {
  it('finds the toolbar and its count', () => {
    expect(selectionBar()).toBeNull();
    document.body.innerHTML = selectionControlBar(12);
    expect(selectionBar()).not.toBeNull();
    expect(selectedCount(selectionBar()!)).toBe(12);
  });
  it('reads the selected thumbnails on screen, in page order', () => {
    document.body.innerHTML = thumbnail(B.toUpperCase(), true) + thumbnail(A, false) + thumbnail(A, true) + thumbnail('nope', true);
    expect(visibleSelectedIds()).toEqual([B, A]);
  });
});

describe('installDownloadCatcher', () => {
  it('wraps fetch once per page', () => {
    const first = installDownloadCatcher();
    const wrapped = window.fetch;
    expect(installDownloadCatcher()).toBe(first);
    expect(window.fetch).toBe(wrapped);
    expect(window.__immichPluginsSelection).toBe(first);
  });

  it('answers the download request while capturing, and only then', async () => {
    installDownloadCatcher();
    const onKey = () => void fetch('/api/download/info', { method: 'POST', body: JSON.stringify({ assetIds: [A, B] }) });
    document.addEventListener('keydown', onKey, { once: true });
    expect(await captureSelectedIds()).toEqual([A, B]);
    expect(window.__immichPluginsSelection!.armed).toBeNull();
  });

  it('catches a single-asset download too', async () => {
    const onKey = () => void fetch(`/api/assets/${A}/original`);
    document.addEventListener('keydown', onKey, { once: true });
    expect(await captureSelectedIds()).toEqual([A]);
  });

  it('gives up after the timeout', async () => {
    expect(await captureSelectedIds(10)).toBeNull();
    expect(window.__immichPluginsSelection!.armed).toBeNull();
  });
});
