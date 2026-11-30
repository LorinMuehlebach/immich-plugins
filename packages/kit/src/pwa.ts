// Immich running as an installed app (home screen, or installed from the browser), and opening
// plugin pages so they stay inside it.

/** What `isInstalledApp` reads: the page's `matchMedia` and Safari's `navigator.standalone`. */
export interface AppWindowLike {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: object;
}

/**
 * Immich runs as an installed app. A new tab there leaves the app: on iOS for Safari, whose
 * storage the app doesn't share, so a handoff written to localStorage would be lost. Plugin pages
 * then open in the app's own window.
 */
export function isInstalledApp(win: AppWindowLike): boolean {
  if ((win.navigator as { standalone?: unknown } | undefined)?.standalone === true) return true;
  if (typeof win.matchMedia !== 'function') return false;
  // Called on `win`: a detached window.matchMedia throws "Illegal invocation".
  return ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some((mode) => win.matchMedia!(`(display-mode: ${mode})`).matches);
}

export interface OpenOptions {
  /** Open in a new tab (Shift/Ctrl/Cmd click). Ignored in the installed app, which keeps one window. */
  newTab?: boolean;
}

/** Opens a plugin page: in this tab, or a new one when asked for and not in the installed app. */
export function openPluginPage(url: string, { newTab = false }: OpenOptions = {}): void {
  if (newTab && !isInstalledApp(window)) window.open(url, '_blank', 'noopener');
  else location.assign(url);
}
