// The loader runtime: one DOM observer, one set of history hooks and one fetch wrapper for all
// plugins on the page. Plugins declare their buttons with `registerPlugin`; the runtime keeps them
// in Immich's toolbars across re-renders and route changes.
//
// loader.js starts it; a plugin's inject.js starts the copy bundled with the kit when no loader is
// on the page (standalone mode). Either way there is one runtime per page:
// `window.__immichPluginLoader`. See docs/plugin-contract.md ("registerPlugin").
import { ACTIONS_SELECTOR, SELECTION_ACTIONS_SELECTOR, iconButton, linkTo, wantsNewTab } from './dom.ts';
import { NAME, SUPPORTED_API_VERSIONS } from './manifest.ts';
import { isExcludedPath, pageContext, parseViewerRoute, type ViewerRoute } from './routes.ts';
import { installDownloadCatcher, selectedCount, selectedIds, selectionBar, type SelectedAssets } from './selection.ts';

export const API_VERSION = 1;
/** On every plugin button: `<plugin name>:<button id>`. */
export const MARKER_ATTR = 'data-immich-plugin';
const SLOT_ATTR = 'data-immich-plugin-slot';
const ASSET_ATTR = 'data-immich-plugin-asset';
/** Buttons without `order` go after those with a smaller one. */
export const DEFAULT_ORDER = 100;
const LOG = '[immich-plugins]';

export type { SelectedAssets, ViewerRoute };

/** Where the selection toolbar is shown. */
export interface SelectionContext {
  /** album:<id>, person:<id> or timeline. */
  page: string;
  /** How many assets Immich says are selected. */
  count: number;
}

export interface ClickContext extends SelectionContext {
  /** The user asked for a new tab (Shift/Ctrl/Cmd); pass it on to `openPluginPage`. */
  newTab: boolean;
}

interface ButtonBase {
  /** `^[a-z0-9][a-z0-9-]{0,62}$`, unique among all the plugin's buttons (viewer and selection). */
  id: string;
  /** Accessible name. */
  label: string;
  /** Tooltip; defaults to `label`. */
  title?: string;
  /** A 24×24 SVG path (e.g. from @mdi/js). */
  icon: string;
  /** Position among all plugins' buttons in the toolbar; then by plugin name. Default 100. */
  order?: number;
}

export interface ViewerButton extends ButtonBase {
  /** Whether the button shows for this asset. Cached per asset while the page is open. */
  visible?: (route: ViewerRoute) => boolean | Promise<boolean>;
  /** The page the button opens (with `openPluginPage`). Cached per asset while the page is open. */
  href: (route: ViewerRoute) => string | Promise<string>;
}

export interface SelectionButton extends ButtonBase {
  /** Whether the button shows. Cached per page and count while the selection lasts. */
  visible?: (ctx: SelectionContext) => boolean | Promise<boolean>;
  /** Called with the full selection (read through Immich's download shortcut when needed). */
  onClick: (sel: SelectedAssets, ctx: ClickContext) => void | Promise<void>;
}

export interface PluginDefinition {
  name: string;
  apiVersion: number;
  viewerButtons?: ViewerButton[];
  selectionButtons?: SelectionButton[];
}

/**
 * `window.__immichPluginLoader`. Shared by every kit version on the page: only ever add optional
 * members, and bump `apiVersion` for anything else.
 */
export interface PluginLoader {
  readonly apiVersion: number;
  /** "loader", or the name of the plugin whose bundled runtime started first (standalone mode). */
  readonly origin: string;
  /** Adds a plugin's buttons. False (and logged) when the definition can't be used. */
  registerPlugin(def: PluginDefinition): boolean;
  /** Forgets the cached `visible`/`href` answers of one plugin (all when omitted) and updates the buttons. */
  refresh(name?: string): void;
}

declare global {
  interface Window {
    __immichPluginLoader?: PluginLoader;
  }
}

interface Registered<T> {
  plugin: string;
  def: T;
  /** `<plugin>:<id>` */
  key: string;
  order: number;
  seq: number;
}

type Answer<T> = { state: 'pending' } | { state: 'done'; value: T } | { state: 'failed' };

interface Wanted {
  key: string;
  fits(el: HTMLElement): boolean;
  make(): HTMLElement;
}

const ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

function byOrder(a: Registered<unknown>, b: Registered<unknown>): number {
  return a.order - b.order || (a.plugin < b.plugin ? -1 : a.plugin > b.plugin ? 1 : 0) || a.seq - b.seq;
}

export interface Runtime {
  loader: PluginLoader;
  /** Runs one update now (normally batched per animation frame). */
  update(): void;
  /** Removes the hooks, the observer and every plugin button (tests). */
  stop(): void;
}

export interface RuntimeOptions {
  /**
   * Called on every update (batched per frame, after the buttons), for the loader's own page
   * additions such as its menu entry. Not part of the plugin API.
   */
  onUpdate?: () => void;
}

/** A runtime with its hooks installed. Most code wants `startRuntime` instead. */
export function createRuntime(origin = 'loader', options: RuntimeOptions = {}): Runtime {
  const viewer: Registered<ViewerButton>[] = [];
  const selection: Registered<SelectionButton>[] = [];
  const plugins = new Set<string>();
  /** `<key>|<assetId>` → href, or null when hidden. */
  const viewerAnswers = new Map<string, Answer<string | null>>();
  /** `<key>|<page>|<count>` → visible. Cleared when the selection toolbar goes away. */
  const selectionAnswers = new Map<string, Answer<boolean>>();
  let seq = 0;
  let stopped = false;

  installDownloadCatcher();

  function fail(key: string, err: unknown): void {
    console.error(`${LOG} ${key}`, err);
  }

  function ask<T>(answers: Map<string, Answer<T>>, cacheKey: string, key: string, run: () => Promise<T>): Answer<T> {
    let answer = answers.get(cacheKey);
    if (answer) return answer;
    answer = { state: 'pending' };
    answers.set(cacheKey, answer);
    let promise: Promise<T>;
    try {
      promise = Promise.resolve(run());
    } catch (err) {
      promise = Promise.reject(err);
    }
    promise.then(
      (value) => {
        if (answers.get(cacheKey)?.state !== 'pending') return; // refreshed meanwhile
        answers.set(cacheKey, { state: 'done', value });
        schedule();
      },
      (err: unknown) => {
        if (answers.get(cacheKey)?.state !== 'pending') return;
        answers.set(cacheKey, { state: 'failed' });
        fail(key, err);
        schedule();
      },
    );
    return answer;
  }

  /** Puts `wanted` first in `container`, in that order; removes this slot's other buttons anywhere. Touches the DOM only when something changed. */
  function place(slot: string, container: Element | null, wanted: Wanted[]): void {
    for (const el of document.querySelectorAll<HTMLElement>(`[${SLOT_ATTR}="${slot}"]`)) {
      const w = wanted.find((x) => x.key === el.getAttribute(MARKER_ATTR));
      if (el.parentElement !== container || !w || !w.fits(el)) el.remove();
    }
    if (!container || !wanted.length) return;
    const head = Array.from(container.children).slice(0, wanted.length);
    if (wanted.every((w, i) => head[i]?.getAttribute(MARKER_ATTR) === w.key)) return;
    const ours = new Map<string, HTMLElement>();
    for (const el of container.querySelectorAll<HTMLElement>(`:scope > [${SLOT_ATTR}="${slot}"]`)) ours.set(el.getAttribute(MARKER_ATTR)!, el);
    container.prepend(...wanted.map((w) => ours.get(w.key) ?? w.make()));
  }

  function mark(button: HTMLElement, slot: string, key: string): void {
    button.setAttribute(MARKER_ATTR, key);
    button.setAttribute(SLOT_ATTR, slot);
  }

  function updateViewer(): void {
    const route = parseViewerRoute(location.pathname);
    const bar = route ? document.querySelector(ACTIONS_SELECTOR) : null;
    if (!route || !bar) return place('viewer', null, []);
    const ref = bar.querySelector(`button:not([${MARKER_ATTR}])`);
    const wanted: Wanted[] = [];
    for (const r of viewer) {
      const answer = ask(viewerAnswers, `${r.key}|${route.assetId}`, r.key, async () => {
        const show = r.def.visible ? await r.def.visible(route) : true;
        if (!show) return null;
        const href = await r.def.href(route);
        if (typeof href !== 'string' || !href) throw new Error('href gave no URL');
        return href;
      });
      if (answer.state !== 'done' || answer.value === null) continue;
      const href = answer.value;
      wanted.push({
        key: r.key,
        fits: (el) => el.getAttribute(ASSET_ATTR) === route.assetId && el.dataset.href === href,
        make: () => {
          const button = iconButton(ref, r.def.label, r.def.icon);
          if (r.def.title) button.title = r.def.title;
          mark(button, 'viewer', r.key);
          button.setAttribute(ASSET_ATTR, route.assetId);
          linkTo(button, href);
          return button;
        },
      });
    }
    place('viewer', bar, wanted);
  }

  function updateSelection(): void {
    const bar = isExcludedPath(location.pathname) ? null : selectionBar();
    if (!bar) {
      selectionAnswers.clear();
      return place('selection', null, []);
    }
    // Immich's actions on the right (share, add to album, …); else the toolbar itself.
    const group = bar.querySelector(SELECTION_ACTIONS_SELECTOR) ?? bar;
    const ref = group.querySelector(`button:not([${MARKER_ATTR}])`);
    const ctx: SelectionContext = { page: pageContext(location.pathname), count: selectedCount(bar) ?? 0 };
    const wanted: Wanted[] = [];
    for (const r of selection) {
      const visible = r.def.visible;
      const answer: Answer<boolean> = visible
        ? ask(selectionAnswers, `${r.key}|${ctx.page}|${ctx.count}`, r.key, async () => (await visible({ ...ctx })) === true)
        : { state: 'done', value: true };
      if (answer.state !== 'done' || !answer.value) continue;
      wanted.push({ key: r.key, fits: () => true, make: () => selectionButton(r, ref, group) });
    }
    place('selection', group, wanted);
  }

  function selectionButton(r: Registered<SelectionButton>, ref: Element | null, group: Element): HTMLButtonElement {
    const button = iconButton(ref, r.def.label, r.def.icon);
    if (r.def.title) button.title = r.def.title;
    mark(button, 'selection', r.key);
    let busy = false;
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (busy) return;
      busy = true;
      const bar = button.closest('nav') ?? group;
      const ctx: ClickContext = { page: pageContext(location.pathname), count: selectedCount(bar) ?? 0, newTab: wantsNewTab(e) };
      void (async () => {
        const sel = await selectedIds(bar);
        if (!sel.ids.length) return;
        await r.def.onClick(sel, ctx);
      })()
        .catch((err: unknown) => fail(r.key, err))
        .finally(() => (busy = false));
    });
    return button;
  }

  function update(): void {
    if (stopped) return;
    try {
      updateViewer();
    } catch (err) {
      console.error(`${LOG} viewer update`, err);
    }
    try {
      updateSelection();
    } catch (err) {
      console.error(`${LOG} selection update`, err);
    }
    try {
      options.onUpdate?.();
    } catch (err) {
      console.error(`${LOG} update hook`, err);
    }
  }

  let scheduled = false;
  function schedule(): void {
    if (scheduled || stopped) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      update();
    });
  }

  function validButton(plugin: string, b: unknown, kind: 'viewer' | 'selection', seen: Set<string>): b is ButtonBase {
    const o = b as Partial<ViewerButton & SelectionButton> | null;
    const problem = !o || typeof o !== 'object'
      ? 'not an object'
      : typeof o.id !== 'string' || !ID.test(o.id)
        ? 'id must match ^[a-z0-9][a-z0-9-]{0,62}$'
        : seen.has(o.id)
          ? `id "${o.id}" is used twice`
          : typeof o.label !== 'string' || !o.label
            ? 'label is missing'
            : typeof o.icon !== 'string' || !o.icon
              ? 'icon is missing'
              : o.order !== undefined && !Number.isFinite(o.order)
                ? 'order must be a number'
                : o.visible !== undefined && typeof o.visible !== 'function'
                  ? 'visible must be a function'
                  : kind === 'viewer' && typeof o.href !== 'function'
                    ? 'href must be a function'
                    : kind === 'selection' && typeof o.onClick !== 'function'
                      ? 'onClick must be a function'
                      : null;
    if (problem) {
      console.error(`${LOG} ${plugin}:${typeof o?.id === 'string' ? o.id : '?'} skipped: ${problem}`);
      return false;
    }
    seen.add(o!.id!);
    return true;
  }

  const loader: PluginLoader = {
    apiVersion: API_VERSION,
    origin,
    registerPlugin(def: PluginDefinition): boolean {
      if (!def || typeof def !== 'object' || typeof def.name !== 'string' || !NAME.test(def.name)) {
        console.error(`${LOG} registerPlugin: name must match ^[a-z0-9][a-z0-9-]{0,62}$`, def);
        return false;
      }
      if (!SUPPORTED_API_VERSIONS.includes(def.apiVersion)) {
        console.error(`${LOG} ${def.name}: apiVersion ${String(def.apiVersion)} is not supported by this loader (supports ${SUPPORTED_API_VERSIONS.join(', ')})`);
        return false;
      }
      if (plugins.has(def.name)) {
        console.warn(`${LOG} ${def.name} is already registered; ignoring the second registration`);
        return false;
      }
      plugins.add(def.name);
      const seen = new Set<string>();
      for (const b of def.viewerButtons ?? []) {
        if (validButton(def.name, b, 'viewer', seen)) viewer.push({ plugin: def.name, def: b, key: `${def.name}:${b.id}`, order: b.order ?? DEFAULT_ORDER, seq: seq++ });
      }
      for (const b of def.selectionButtons ?? []) {
        if (validButton(def.name, b, 'selection', seen)) selection.push({ plugin: def.name, def: b, key: `${def.name}:${b.id}`, order: b.order ?? DEFAULT_ORDER, seq: seq++ });
      }
      viewer.sort(byOrder);
      selection.sort(byOrder);
      schedule();
      return true;
    },
    refresh(name?: string): void {
      for (const answers of [viewerAnswers, selectionAnswers] as Map<string, unknown>[]) {
        for (const k of [...answers.keys()]) if (!name || k.startsWith(`${name}:`)) answers.delete(k);
      }
      schedule();
    },
  };

  // Immich is a single-page app: watch history calls, the Navigation API and DOM changes.
  const originals = { pushState: history.pushState, replaceState: history.replaceState };
  for (const fn of ['pushState', 'replaceState'] as const) {
    const original = originals[fn];
    history[fn] = function (this: History, ...args: Parameters<History['pushState']>) {
      const result = original.apply(this, args);
      schedule();
      return result;
    };
  }
  const navigation = (window as { navigation?: EventTarget }).navigation;
  addEventListener('popstate', schedule);
  navigation?.addEventListener('navigatesuccess', schedule);
  const observer = new MutationObserver(schedule);
  const observe = () => observer.observe(document.body, { childList: true, subtree: true });
  if (document.body) observe();
  else document.addEventListener('DOMContentLoaded', observe, { once: true });
  schedule();

  return {
    loader,
    update,
    stop() {
      stopped = true;
      observer.disconnect();
      history.pushState = originals.pushState;
      history.replaceState = originals.replaceState;
      removeEventListener('popstate', schedule);
      navigation?.removeEventListener('navigatesuccess', schedule);
      document.removeEventListener('DOMContentLoaded', observe);
      for (const el of document.querySelectorAll(`[${SLOT_ATTR}]`)) el.remove();
      if (window.__immichPluginLoader === loader) delete window.__immichPluginLoader;
    },
  };
}

/**
 * The page's runtime: the one already there (from loader.js or another plugin), or a new one.
 * `origin` names who starts it ("loader", or a plugin name in standalone mode). `options` only
 * apply to a new runtime.
 */
export function startRuntime(origin = 'loader', options: RuntimeOptions = {}): PluginLoader {
  if (window.__immichPluginLoader) return window.__immichPluginLoader;
  const { loader } = createRuntime(origin, options);
  window.__immichPluginLoader = loader;
  return loader;
}
