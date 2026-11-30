// Immich's multi-select mode: which assets are selected.
//
// Immich only keeps the thumbnails on screen in the page, so after "select all" most selected
// assets have no element to read. Immich's own download (Shift+D) knows them all: it posts their
// ids to /api/download/info. To get the full list, the runtime presses Shift+D with that one
// request caught and answered with "nothing to download".
//
// Only one fetch wrapper is installed per page, shared through `window.__immichPluginsSelection`,
// so plugins (and kit copies of different versions) don't stack wrappers or race.
import { SELECTED_THUMB_SELECTOR, SELECTION_BAR_SELECTOR, SELECTION_COUNT_SELECTOR } from './dom.ts';
import { UUID } from './routes.ts';

const DOWNLOAD_INFO = /\/api\/download\/info(?:\?|$)/;
const DOWNLOAD_ARCHIVE = /\/api\/download\/archive(?:\?|$)/;
const ORIGINAL = /\/api\/assets\/([0-9a-f-]{36})\/original(?:\?|$)/i;

/** The selection toolbar, when assets are selected (it shows their number). */
export function selectionBar(): HTMLElement | null {
  const bar = document.querySelector<HTMLElement>(SELECTION_BAR_SELECTOR);
  return bar && selectedCount(bar) !== null ? bar : null;
}

/** "12" from the toolbar's count (the short form Immich shows on small screens, in any language). */
export function selectedCount(bar: Element): number | null {
  for (const p of bar.querySelectorAll(SELECTION_COUNT_SELECTOR)) {
    const text = p.textContent?.trim() ?? '';
    if (/^\d+$/.test(text)) return Number(text);
  }
  return null;
}

/** Ids of the selected assets that are on screen, in page order. */
export function visibleSelectedIds(): string[] {
  const ids = new Set<string>();
  for (const el of document.querySelectorAll<HTMLElement>(SELECTED_THUMB_SELECTOR)) {
    const id = el.dataset.asset;
    if (id && UUID.test(id)) ids.add(id.toLowerCase());
  }
  return [...ids];
}

/** Ids from the body of Immich's download request; null when it isn't one. */
export function idsFromDownloadBody(body: unknown): string[] | null {
  try {
    const parsed = typeof body === 'string' ? (JSON.parse(body) as { assetIds?: unknown }) : null;
    const ids = parsed?.assetIds;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && UUID.test(id)).map((id) => id.toLowerCase()) : null;
  } catch {
    return null;
  }
}

/**
 * The page-wide catcher. Its shape is shared between kit versions on one page: only add optional
 * fields, never change `armed`.
 */
export interface DownloadCatcher {
  version: 1;
  /** Set while a capture runs; called once with the ids. */
  armed: ((ids: string[]) => void) | null;
}

declare global {
  interface Window {
    __immichPluginsSelection?: DownloadCatcher;
  }
}

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
}

/** Wraps fetch once per page; later calls return the same catcher. Outside a capture every request goes through untouched. */
export function installDownloadCatcher(): DownloadCatcher {
  if (window.__immichPluginsSelection) return window.__immichPluginsSelection;
  const catcher: DownloadCatcher = { version: 1, armed: null };
  window.__immichPluginsSelection = catcher;
  const original = window.fetch;
  window.fetch = async function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const armed = catcher.armed;
    if (armed) {
      const url = requestUrl(input);
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (method === 'POST' && DOWNLOAD_INFO.test(url)) {
        let body: unknown = init?.body;
        if (body === undefined && input instanceof Request) body = await input.clone().text();
        const ids = idsFromDownloadBody(body);
        if (ids) {
          catcher.armed = null;
          armed(ids);
          return new Response(JSON.stringify({ totalSize: 0, archives: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
      }
      // Never let a download through while capturing.
      const single = method === 'GET' ? ORIGINAL.exec(url) : null;
      if (single) {
        catcher.armed = null;
        armed([single[1]!.toLowerCase()]);
        return new Response(null, { status: 204 });
      }
      if (DOWNLOAD_ARCHIVE.test(url)) return new Response(null, { status: 204 });
    }
    return original.apply(this, [input, init] as Parameters<typeof fetch>);
  } as typeof fetch;
  return catcher;
}

/**
 * All selected ids via Immich's download shortcut, or null when Immich didn't ask within the
 * timeout (its shortcut or request changed). Immich clears the selection afterwards, as after a
 * download.
 */
export function captureSelectedIds(timeoutMs = 2000): Promise<string[] | null> {
  const catcher = installDownloadCatcher();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (catcher.armed === done) catcher.armed = null;
      resolve(null);
    }, timeoutMs);
    const done = (ids: string[]) => {
      clearTimeout(timer);
      resolve(ids);
    };
    catcher.armed = done;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', code: 'KeyD', shiftKey: true, bubbles: true, cancelable: true }));
  });
}

/** The selection handed to a plugin: every selected id, and how many Immich said were selected. */
export interface SelectedAssets {
  ids: string[];
  /** Immich's count; `ids` can be shorter when some couldn't be read. */
  expected: number;
}

/** Every selected id: the visible ones, or all of them via the download shortcut when some are off screen. */
export async function selectedIds(bar: Element): Promise<SelectedAssets> {
  const expected = selectedCount(bar) ?? 0;
  let ids = visibleSelectedIds();
  if (ids.length < expected) ids = (await captureSelectedIds()) ?? ids;
  return { ids, expected };
}
