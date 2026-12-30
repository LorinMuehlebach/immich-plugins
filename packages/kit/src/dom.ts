// Immich's DOM: every selector the kit relies on lives here, each with the Immich versions it was
// checked against, plus the round icon buttons styled like Immich's own.
import { openPluginPage } from './pwa.ts';

// Immich v3.3.6 / v3.4.0 / v4.0.1: web/src/lib/components/asset-viewer/AssetViewerNavBar.svelte
/** The asset viewer's toolbar (share, info, favourite, …). Plugin viewer buttons go first in it. */
export const ACTIONS_SELECTOR = '[data-testid="asset-viewer-navbar-actions"]';

// Immich v3.3.6 / v3.4.0 / v4.0.1: ControlAppBar.svelte (data-testid) around @immich/ui 0.91 ControlBar
// (the <nav>), filled by timeline/AssetSelectControlBar.svelte.
/** The toolbar shown while assets are selected. */
export const SELECTION_BAR_SELECTOR = '[data-testid="control-bar"] nav';
/** In the selection toolbar: the count, short form (`<p class="block sm:hidden">12</p>`) and long form. */
export const SELECTION_COUNT_SELECTOR = '.text-primary p';
/** In the selection toolbar: the group of actions on the right (ControlBarOverflow). */
export const SELECTION_ACTIONS_SELECTOR = '.ms-auto';

// Immich v3.3.6 / v3.4.0 / v4.0.1: web/src/lib/components/assets/thumbnail/Thumbnail.svelte
/** A selected thumbnail on screen; `data-asset` holds its id. */
export const SELECTED_THUMB_SELECTOR = '[data-thumbnail-focus-container][data-selected="true"][data-asset]';

// Immich v3.4.0 / v4.0.1: web/src/lib/components/shared-components/navigation-bar/AccountInfoPanel.svelte
/** The account menu (opened from the avatar at the top right). */
export const ACCOUNT_PANEL_SELECTOR = '#account-info-panel';
/** Its "Account settings" button, a link styled like the loader's own menu entry should be. */
export const ACCOUNT_SETTINGS_LINK_SELECTOR = '#account-info-panel a[href="/user-settings"]';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A round icon button styled like `ref` (one of Immich's own); `iconPath` is a 24×24 SVG path. */
export function iconButton(ref: Element | null | undefined, label: string, iconPath: string): HTMLButtonElement {
  const refSvg = ref?.querySelector('svg');
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  if (ref) {
    button.className = ref.className;
  } else {
    // Immich changed its markup; still show a usable round button.
    button.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:9999px;' +
      'border:0;background:transparent;color:inherit;cursor:pointer;';
  }
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [name, fallback] of [
    ['width', '60%'],
    ['height', '60%'],
    ['viewBox', '0 0 24 24'],
    ['class', ''],
    ['stroke', 'transparent'],
    ['stroke-width', '2'],
  ] as const) {
    const value = refSvg?.getAttribute(name) ?? fallback;
    if (value) svg.setAttribute(name, value);
  }
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', iconPath);
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  button.append(svg);
  return button;
}

/** Whether a click asks for a new tab: Ctrl/Cmd/Shift. */
export function wantsNewTab(e: MouseEvent): boolean {
  return e.ctrlKey || e.metaKey || e.shiftKey;
}

/** Opens `url` on click in this tab; Ctrl/Cmd/Shift/middle click opens a new tab (not in Immich's installed app). */
export function linkTo(button: HTMLButtonElement, url: string): void {
  button.dataset.href = url;
  button.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openPluginPage(url, { newTab: wantsNewTab(e) });
  });
  button.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    e.stopPropagation();
    openPluginPage(url, { newTab: true });
  });
}

/** Removes the elements carrying `attr`, except those `keep` accepts. */
export function removeMarked(attr: string, keep?: (el: HTMLElement) => boolean): void {
  for (const el of document.querySelectorAll<HTMLElement>(`[${attr}]`)) if (!keep?.(el)) el.remove();
}
