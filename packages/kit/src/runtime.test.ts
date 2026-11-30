// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS_SELECTOR, SELECTION_ACTIONS_SELECTOR } from './dom.ts';
import { selectionControlBar, thumbnail, viewerNavBar } from './fixtures/immich-3.4.ts';
import { refreshPlugin, registerPlugin } from './register.ts';
import { MARKER_ATTR, createRuntime, startRuntime, type PluginDefinition, type Runtime, type SelectionButton, type ViewerButton } from './runtime.ts';

const A = '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0';
const B = '11111111-2222-3333-4444-555555555555';
const C = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const ALBUM = '99999999-8888-7777-6666-555555555555';
const ICON = 'M1,1H23V23H1Z';

let rt: Runtime;

function go(path: string): void {
  history.replaceState(null, '', path);
}

/** Lets callbacks resolve and runs the updates they schedule. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 0));
    rt.update();
  }
}

const viewerBar = () => document.querySelector(ACTIONS_SELECTOR)!;
const selectionGroup = () => document.querySelector(`[data-testid="control-bar"] nav ${SELECTION_ACTIONS_SELECTOR}`)!;
const ours = (root: ParentNode = document) => Array.from(root.querySelectorAll<HTMLElement>(`[${MARKER_ATTR}]`), (el) => el.getAttribute(MARKER_ATTR));
const labels = (root: Element) => Array.from(root.children, (el) => el.getAttribute(MARKER_ATTR) ?? el.getAttribute('aria-label') ?? el.getAttribute('role'));

const viewerButton = (id: string, extra: Partial<ViewerButton> = {}): ViewerButton => ({
  id,
  label: `Label ${id}`,
  icon: ICON,
  href: (route) => `/p/${id}?asset=${route.assetId}`,
  ...extra,
});

const selButton = (id: string, extra: Partial<SelectionButton> = {}): SelectionButton => ({
  id,
  label: `Label ${id}`,
  icon: ICON,
  onClick: () => {},
  ...extra,
});

const plugin = (name: string, def: Partial<PluginDefinition>): PluginDefinition => ({ name, apiVersion: 1, ...def });

beforeEach(() => {
  document.body.innerHTML = '';
  go('/photos');
  rt = createRuntime('test');
});

afterEach(() => {
  rt.stop();
  delete window.__immichPluginLoader;
  vi.restoreAllMocks();
});

describe('viewer buttons', () => {
  it('go first in the toolbar, sorted by order then plugin name, styled like Immich', async () => {
    rt.loader.registerPlugin(plugin('zeta', { viewerButtons: [viewerButton('a', { order: 10 })] }));
    rt.loader.registerPlugin(plugin('alpha', { viewerButtons: [viewerButton('b', { order: 10 }), viewerButton('c', { order: 5 })] }));
    rt.loader.registerPlugin(plugin('beta', { viewerButtons: [viewerButton('d')] }));
    document.body.innerHTML = viewerNavBar(true);
    go(`/photos/${A}`);
    await settle();

    expect(labels(viewerBar())).toEqual(['alpha:c', 'alpha:b', 'zeta:a', 'beta:d', 'Loading', 'Share', 'Info', 'Favorite', 'Edit', 'Delete', 'More']);
    const button = viewerBar().querySelector<HTMLButtonElement>('[data-immich-plugin="alpha:c"]')!;
    expect(button.className).toBe(viewerBar().querySelector('[aria-label="Share"]')!.className);
    expect(button.getAttribute('aria-label')).toBe('Label c');
    expect(button.querySelector('path')!.getAttribute('d')).toBe(ICON);
    expect(button.dataset.href).toBe(`/p/c?asset=${A}`);
  });

  it('use the title as tooltip when given', async () => {
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a', { title: 'Open in p' })] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    expect(viewerBar().querySelector<HTMLElement>('[data-immich-plugin="p:a"]')!.title).toBe('Open in p');
  });

  it('pass the route, including the album context', async () => {
    const visible = vi.fn(() => true);
    const href = vi.fn(() => '/p/');
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a', { visible, href })] }));
    document.body.innerHTML = viewerNavBar();
    go(`/albums/${ALBUM}/photos/${A}`);
    await settle();
    expect(visible).toHaveBeenCalledWith({ assetId: A, context: `album:${ALBUM}` });
    expect(href).toHaveBeenCalledWith({ assetId: A, context: `album:${ALBUM}` });
  });

  it('hide when visible says no, sync or async', async () => {
    rt.loader.registerPlugin(
      plugin('p', {
        viewerButtons: [
          viewerButton('no', { visible: () => false }),
          viewerButton('later', { visible: async () => true }),
          viewerButton('never', { visible: async () => false }),
        ],
      }),
    );
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    expect(ours()).toEqual(['p:later']);
  });

  it('a throwing or rejecting callback hides only that button and is logged under its name', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    rt.loader.registerPlugin(
      plugin('bad', {
        viewerButtons: [
          viewerButton('throws', { visible: () => { throw new Error('boom'); } }),
          viewerButton('rejects', { href: () => Promise.reject(new Error('nope')) }),
          viewerButton('empty', { href: () => '' }),
        ],
      }),
    );
    rt.loader.registerPlugin(plugin('good', { viewerButtons: [viewerButton('ok')] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    expect(ours()).toEqual(['good:ok']);
    const logged = error.mock.calls.map((c) => c[0]);
    expect(logged).toEqual(expect.arrayContaining(['[immich-plugins] bad:throws', '[immich-plugins] bad:rejects', '[immich-plugins] bad:empty']));
  });

  it('cache visible and href per asset, and follow navigation to the next asset', async () => {
    const visible = vi.fn((route: { assetId: string }) => route.assetId !== C);
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a', { visible })] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    await settle();
    expect(visible).toHaveBeenCalledTimes(1);
    const first = viewerBar().querySelector<HTMLElement>(`[${MARKER_ATTR}]`)!;
    expect(first.dataset.href).toBe(`/p/a?asset=${A}`);

    go(`/photos/${B}`);
    await settle();
    const second = viewerBar().querySelector<HTMLElement>(`[${MARKER_ATTR}]`)!;
    expect(second.dataset.href).toBe(`/p/a?asset=${B}`);
    expect(ours()).toEqual(['p:a']);

    go(`/photos/${C}`);
    await settle();
    expect(ours()).toEqual([]);

    go(`/photos/${A}`);
    await settle();
    expect(ours()).toEqual(['p:a']);
    expect(visible).toHaveBeenCalledTimes(3);
  });

  it('come back once after Immich re-renders the toolbar, never duplicated, and are left alone otherwise', async () => {
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a'), viewerButton('b')] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    const before = viewerBar().querySelector(`[${MARKER_ATTR}]`);
    await settle();
    expect(viewerBar().querySelector(`[${MARKER_ATTR}]`)).toBe(before);

    document.body.innerHTML = viewerNavBar();
    await settle();
    await settle();
    expect(ours()).toEqual(['p:a', 'p:b']);

    // Immich puts its loading indicator first: ours move back in front, the same elements.
    const a = viewerBar().querySelector('[data-immich-plugin="p:a"]');
    viewerBar().insertAdjacentHTML('afterbegin', '<div role="status"></div>');
    await settle();
    expect(labels(viewerBar()).slice(0, 3)).toEqual(['p:a', 'p:b', 'status']);
    expect(viewerBar().querySelector('[data-immich-plugin="p:a"]')).toBe(a);
  });

  it('are removed when the viewer closes', async () => {
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a')] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    expect(ours()).toEqual(['p:a']);
    go('/photos');
    await settle();
    expect(ours()).toEqual([]);
  });

  it.each([`/share/key/photos/${A}`, `/s/slug/photos/${A}`, `/trash/photos/${A}`, `/locked/photos/${A}`])('are left out on %s', async (path) => {
    const visible = vi.fn(() => true);
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a', { visible })] }));
    document.body.innerHTML = viewerNavBar();
    go(path);
    await settle();
    expect(ours()).toEqual([]);
    expect(visible).not.toHaveBeenCalled();
  });

  it('open the page here, or in a new tab with Shift/Ctrl/Cmd or a middle click', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((() => ({ matches: false })) as unknown as typeof window.matchMedia);
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {});
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a')] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    const button = viewerBar().querySelector<HTMLElement>(`[${MARKER_ATTR}]`)!;
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(assign).toHaveBeenCalledWith(`/p/a?asset=${A}`);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));
    button.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
    expect(open).toHaveBeenCalledTimes(3);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('ask again after refresh', async () => {
    let show = false;
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a', { visible: () => show })] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    expect(ours()).toEqual([]);
    show = true;
    rt.loader.refresh('other');
    await settle();
    expect(ours()).toEqual([]);
    rt.loader.refresh('p');
    await settle();
    expect(ours()).toEqual(['p:a']);
  });
});

describe('selection buttons', () => {
  function select(ids: string[], count = ids.length): void {
    document.body.innerHTML = selectionControlBar(count) + ids.map((id) => thumbnail(id, true)).join('') + thumbnail(C, false);
  }

  it('go first among Immich\'s actions on the right, in order', async () => {
    rt.loader.registerPlugin(plugin('p', { selectionButtons: [selButton('b', { order: 20 }), selButton('a', { order: 10 })] }));
    rt.loader.registerPlugin(plugin('q', { selectionButtons: [selButton('c', { order: 15 })] }));
    select([A]);
    await settle();
    expect(labels(selectionGroup())).toEqual(['p:a', 'q:c', 'p:b', 'Share', 'Favorite', 'Add to album', 'Delete', 'More']);
  });

  it('get the page and count in visible, cached per count', async () => {
    const visible = vi.fn((ctx: { count: number }) => ctx.count >= 2);
    rt.loader.registerPlugin(plugin('p', { selectionButtons: [selButton('two', { visible })] }));
    go(`/albums/${ALBUM}`);
    select([A]);
    await settle();
    await settle();
    expect(ours()).toEqual([]);
    expect(visible).toHaveBeenCalledTimes(1);
    expect(visible).toHaveBeenCalledWith({ page: `album:${ALBUM}`, count: 1 });
    select([A, B]);
    await settle();
    expect(ours()).toEqual(['p:two']);
  });

  it('go away with the selection', async () => {
    rt.loader.registerPlugin(plugin('p', { selectionButtons: [selButton('a')] }));
    select([A]);
    await settle();
    expect(ours()).toEqual(['p:a']);
    document.body.innerHTML = '';
    await settle();
    expect(ours()).toEqual([]);
  });

  it('are left out in the trash and shared links', async () => {
    rt.loader.registerPlugin(plugin('p', { selectionButtons: [selButton('a')] }));
    go('/trash');
    select([A]);
    await settle();
    expect(ours()).toEqual([]);
  });

  it('hand the visible selection to onClick, with newTab for Shift', async () => {
    const onClick = vi.fn();
    rt.loader.registerPlugin(plugin('p', { selectionButtons: [selButton('a', { onClick })] }));
    go(`/albums/${ALBUM}`);
    select([B, A]);
    await settle();
    const button = selectionGroup().querySelector<HTMLElement>(`[${MARKER_ATTR}]`)!;
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
    await vi.waitFor(() => expect(onClick).toHaveBeenCalled());
    expect(onClick).toHaveBeenCalledWith({ ids: [B, A], expected: 2 }, { page: `album:${ALBUM}`, count: 2, newTab: true });
  });

  it('read the whole selection through Immich\'s download shortcut when some are off screen', async () => {
    const onClick = vi.fn();
    const all = [A, B, C];
    // Immich: Shift+D posts the selected ids to /api/download/info.
    const shortcut = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === 'D') void fetch('/api/download/info', { method: 'POST', body: JSON.stringify({ assetIds: all }) });
    };
    document.addEventListener('keydown', shortcut);
    try {
      rt.loader.registerPlugin(plugin('p', { selectionButtons: [selButton('a', { onClick })] }));
      select([A], 3);
      await settle();
      selectionGroup().querySelector<HTMLElement>(`[${MARKER_ATTR}]`)!.click();
      await vi.waitFor(() => expect(onClick).toHaveBeenCalled());
      expect(onClick.mock.calls[0]![0]).toEqual({ ids: all, expected: 3 });
      expect(onClick.mock.calls[0]![1]).toMatchObject({ newTab: false, count: 3 });
    } finally {
      document.removeEventListener('keydown', shortcut);
    }
  });

  it('log a failing onClick under the button\'s name and stay usable', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onClick = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(undefined);
    rt.loader.registerPlugin(plugin('p', { selectionButtons: [selButton('a', { onClick })] }));
    select([A]);
    await settle();
    const button = selectionGroup().querySelector<HTMLElement>(`[${MARKER_ATTR}]`)!;
    button.click();
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith('[immich-plugins] p:a', expect.any(Error)));
    button.click();
    await vi.waitFor(() => expect(onClick).toHaveBeenCalledTimes(2));
  });
});

describe('onUpdate', () => {
  it("runs the loader's hook on every update, and survives it throwing", async () => {
    rt.stop();
    delete window.__immichPluginLoader;
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    rt = createRuntime('loader', {
      onUpdate: () => {
        calls++;
        if (calls === 1) throw new Error('once');
      },
    });
    rt.loader.registerPlugin(plugin('p', { viewerButtons: [viewerButton('a')] }));
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    expect(calls).toBeGreaterThan(1);
    expect(error).toHaveBeenCalledWith('[immich-plugins] update hook', expect.any(Error));
    expect(ours()).toEqual(['p:a']);
  });
});

describe('registerPlugin', () => {
  it('refuses an unknown apiVersion, a bad name and a second registration of a name', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(rt.loader.registerPlugin({ name: 'p', apiVersion: 2 })).toBe(false);
    expect(rt.loader.registerPlugin({ name: 'P', apiVersion: 1 })).toBe(false);
    expect(rt.loader.registerPlugin({ name: 'p', apiVersion: 1 })).toBe(true);
    expect(rt.loader.registerPlugin({ name: 'p', apiVersion: 1 })).toBe(false);
    expect(error).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('skips invalid buttons and keeps the rest', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    rt.loader.registerPlugin(
      plugin('p', {
        viewerButtons: [
          viewerButton('ok'),
          viewerButton('ok'),
          viewerButton('Bad id'),
          { ...viewerButton('nohref'), href: undefined } as unknown as ViewerButton,
          viewerButton('noicon', { icon: '' }),
        ],
        selectionButtons: [selButton('ok'), { ...selButton('noclick'), onClick: 'x' } as unknown as SelectionButton],
      }),
    );
    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await settle();
    expect(ours()).toEqual(['p:ok']);
    expect(error).toHaveBeenCalledTimes(6);
  });
});

describe('one runtime per page', () => {
  beforeEach(() => {
    rt.stop();
    delete window.__immichPluginLoader;
  });

  it('startRuntime reuses the runtime already on the page', () => {
    const first = startRuntime('loader');
    expect(startRuntime('immich-raw')).toBe(first);
    expect(window.__immichPluginLoader).toBe(first);
    expect(first.origin).toBe('loader');
  });

  it('a plugin without a loader starts the bundled runtime; the next plugin registers with it', async () => {
    rt = createRuntime('ignored');
    rt.stop(); // keep afterEach happy; the global one is what counts here
    expect(registerPlugin(plugin('first', { viewerButtons: [viewerButton('a')] }))).toBe(true);
    const loader = window.__immichPluginLoader!;
    expect(loader.origin).toBe('first');
    expect(registerPlugin(plugin('second', { viewerButtons: [viewerButton('b', { order: 1 })] }))).toBe(true);
    expect(window.__immichPluginLoader).toBe(loader);

    document.body.innerHTML = viewerNavBar();
    go(`/photos/${A}`);
    await vi.waitFor(() => expect(ours()).toEqual(['second:b', 'first:a']));
    refreshPlugin('first');
    await vi.waitFor(() => expect(ours()).toEqual(['second:b', 'first:a']));
  });
});
