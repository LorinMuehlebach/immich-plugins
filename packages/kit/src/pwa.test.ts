// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isInstalledApp, openPluginPage } from './pwa.ts';

const media = (modes: string[]) => (q: string) => ({ matches: modes.some((m) => q === `(display-mode: ${m})`) });

describe('isInstalledApp', () => {
  it('is false in a browser tab', () => {
    expect(isInstalledApp({ matchMedia: media(['browser']), navigator: {} })).toBe(false);
    expect(isInstalledApp({})).toBe(false);
  });
  it('is true for the display modes of an installed app', () => {
    for (const m of ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay']) expect(isInstalledApp({ matchMedia: media([m]) })).toBe(true);
  });
  it("is true on iOS's home screen (navigator.standalone)", () => {
    expect(isInstalledApp({ matchMedia: media([]), navigator: { standalone: true } })).toBe(true);
  });
});

describe('openPluginPage', () => {
  afterEach(() => vi.restoreAllMocks());

  function spies(installed: boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation(((q: string) => ({ matches: installed && q === '(display-mode: standalone)' })) as typeof window.matchMedia);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => {});
    return { open, assign };
  }

  it('opens in this tab by default', () => {
    const { open, assign } = spies(false);
    openPluginPage('/p/');
    expect(assign).toHaveBeenCalledWith('/p/');
    expect(open).not.toHaveBeenCalled();
  });
  it('opens a new tab when asked', () => {
    const { open, assign } = spies(false);
    openPluginPage('/p/', { newTab: true });
    expect(open).toHaveBeenCalledWith('/p/', '_blank', 'noopener');
    expect(assign).not.toHaveBeenCalled();
  });
  it('stays in the installed app window', () => {
    const { open, assign } = spies(true);
    openPluginPage('/p/', { newTab: true });
    expect(assign).toHaveBeenCalledWith('/p/');
    expect(open).not.toHaveBeenCalled();
  });
});
