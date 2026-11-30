// "Plugins" in Immich's account menu: a link to the loader's status and install-help page
// (/immich-plugins/). A copy of Immich's own "Account settings" link, so it looks the same.
import { ACCOUNT_SETTINGS_LINK_SELECTOR } from '@immich-frontend-plugins/kit/dom';

export const MENU_ATTR = 'data-immich-plugins-menu';
export const STATUS_PAGE = '/immich-plugins/';
// Material Design Icons "puzzle-outline" (Apache-2.0).
const ICON =
  'M22,13.5C22,15.26 20.7,16.72 19,16.96V20A2,2 0 0,1 17,22H13.2V21.7A2.7,2.7 0 0,0 10.5,19C9,19 7.8,20.21 7.8,21.7V22H4A2,2 0 0,1 2,20V16.2H2.3C3.79,16.2 5,15 5,13.5C5,12 3.79,10.8 2.3,10.8H2V7A2,2 0 0,1 4,5H7.04C7.28,3.3 8.74,2 10.5,2C12.26,2 13.72,3.3 13.96,5H17A2,2 0 0,1 19,7V10.04C20.7,10.28 22,11.74 22,13.5M17,15H18.5A1.5,1.5 0 0,0 20,13.5A1.5,1.5 0 0,0 18.5,12H17V7H12V5.5A1.5,1.5 0 0,0 10.5,4A1.5,1.5 0 0,0 9,5.5V7H4V9.12C5.76,9.8 7,11.5 7,13.5C7,15.5 5.75,17.2 4,17.88V20H6.12C6.8,18.25 8.5,17 10.5,17C12.5,17 14.2,18.25 14.88,20H17V15Z';

/** Adds the entry at the end of the menu's group of links (after Administration for admins), once. */
export function updateMenuLink(label = 'Plugins'): void {
  const settings = document.querySelector<HTMLAnchorElement>(ACCOUNT_SETTINGS_LINK_SELECTOR);
  const group = settings?.parentElement;
  const existing = document.querySelector<HTMLElement>(`[${MENU_ATTR}]`);
  if (!settings || !group) {
    existing?.remove();
    return;
  }
  if (existing && existing === group.lastElementChild) return;
  existing?.remove();
  const link = settings.cloneNode(true) as HTMLAnchorElement;
  link.setAttribute(MENU_ATTR, '');
  link.href = STATUS_PAGE;
  link.removeAttribute('aria-current');
  // Not one of Immich's own routes: a full page load instead of Immich's client-side router.
  link.setAttribute('data-sveltekit-reload', '');
  link.querySelector('svg path')?.setAttribute('d', ICON);
  const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
  let labelled = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    node.textContent = labelled ? '' : label;
    labelled = true;
  }
  if (!labelled) link.append(label);
  group.append(link);
}
