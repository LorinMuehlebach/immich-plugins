// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { accountPanel } from '../../kit/src/fixtures/immich-3.4.ts';
import { MENU_ATTR, STATUS_PAGE, updateMenuLink } from './menu.ts';

const entry = () => document.querySelector<HTMLAnchorElement>(`[${MENU_ATTR}]`);

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('updateMenuLink', () => {
  it("adds Plugins after Immich's own links, looking like them, once", () => {
    document.body.innerHTML = accountPanel(true);
    updateMenuLink();
    updateMenuLink();
    const links = [...document.querySelectorAll('#account-info-panel .gap-1 > a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Account Settings', 'Administration', 'Plugins']);
    const link = entry()!;
    expect(link.getAttribute('href')).toBe(STATUS_PAGE);
    expect(link.hasAttribute('data-sveltekit-reload')).toBe(true);
    expect(link.className).toBe(document.querySelector('a[href="/user-settings"]')!.className);
    expect(link.querySelector('path')!.getAttribute('d')).toMatch(/^M22,13\.5/);
    expect(document.querySelectorAll(`[${MENU_ATTR}]`)).toHaveLength(1);
  });

  it('works for users without Administration, and goes when the menu closes', () => {
    document.body.innerHTML = accountPanel(false);
    updateMenuLink();
    expect(entry()?.previousElementSibling?.getAttribute('href')).toBe('/user-settings');
    document.body.innerHTML = '';
    updateMenuLink();
    expect(entry()).toBeNull();
  });

  it('moves back to the end when Immich adds a link after it', () => {
    document.body.innerHTML = accountPanel(false);
    updateMenuLink();
    document.querySelector('#account-info-panel .gap-1')!.insertAdjacentHTML('beforeend', '<a href="/x">X</a>');
    updateMenuLink();
    expect(document.querySelector('#account-info-panel .gap-1')!.lastElementChild).toBe(entry());
  });
});
