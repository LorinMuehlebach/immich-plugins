// Which browser the status page runs in, and how Immich is installed as an app there.

export type Platform = 'ios' | 'android' | 'desktop-chromium' | 'desktop-safari' | 'desktop-firefox' | 'other';

/** From the user agent; iPads ask for the desktop site, so a "Mac" with a touch screen is iOS. */
export function detectPlatform(ua: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Firefox\//.test(ua)) return 'desktop-firefox';
  if (/Edg\/|Chrome\/|Chromium\//.test(ua)) return 'desktop-chromium';
  if (/Macintosh/.test(ua) && /Safari\//.test(ua)) return 'desktop-safari';
  return 'other';
}

export type InstallHelp =
  | { kind: 'installed' }
  | { kind: 'needs-https' }
  /** Chrome/Edge offered the install prompt: show an Install button. */
  | { kind: 'prompt' }
  | { kind: 'steps'; steps: string[] }
  | { kind: 'unsupported'; text: string };

export interface InstallState {
  /** The page is a secure context (HTTPS, or localhost). */
  secure: boolean;
  /** Already running as the installed app. */
  installed: boolean;
  /** A beforeinstallprompt event was caught. */
  canPrompt: boolean;
}

/** What to tell the user about installing Immich (with its plugins) as an app. */
export function installHelp(platform: Platform, state: InstallState): InstallHelp {
  if (state.installed) return { kind: 'installed' };
  // Browsers install web apps from HTTPS pages only (localhost aside).
  if (!state.secure) return { kind: 'needs-https' };
  if (state.canPrompt) return { kind: 'prompt' };
  switch (platform) {
    case 'ios':
      return {
        kind: 'steps',
        steps: [
          'Tap the Share button (the square with an arrow; in Safari on iOS 26 it is in the ⋯ menu).',
          'Choose “Add to Home Screen”.',
          'If it shows “Open as Web App”, leave it on. Tap “Add”.',
        ],
      };
    case 'android':
      return {
        kind: 'steps',
        steps: ['Open the browser menu (⋮).', 'Choose “Install app” or “Add to Home screen”.', 'Confirm with “Install”.'],
      };
    case 'desktop-chromium':
      return {
        kind: 'steps',
        steps: [
          'Click the install icon at the right end of the address bar.',
          'Or use the menu: in Chrome “Cast, save, and share” → “Install page as app”; in Edge “Apps” → “Install this site as an app”.',
        ],
      };
    case 'desktop-safari':
      return { kind: 'steps', steps: ['In the menu bar choose File → “Add to Dock” (macOS Sonoma or later).'] };
    case 'desktop-firefox':
      return {
        kind: 'unsupported',
        text: 'Firefox on computers doesn’t install web apps. Immich and its plugins work here as a website; to install them as an app, use Chrome, Edge or Safari.',
      };
    default:
      return { kind: 'steps', steps: ['Look in the browser’s menu for “Install” or “Add to Home Screen”.'] };
  }
}
