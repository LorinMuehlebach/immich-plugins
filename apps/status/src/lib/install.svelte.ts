// Chrome's and Edge's install prompt: caught as early as possible (it can fire before the page
// is mounted) and shown later as an Install button.

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;

export const installPrompt = $state({ available: false, installed: false });

export function listenForInstallPrompt(): void {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    installPrompt.available = true;
  });
  addEventListener('appinstalled', () => {
    deferred = null;
    installPrompt.available = false;
    installPrompt.installed = true;
  });
}

export async function promptInstall(): Promise<void> {
  const e = deferred;
  if (!e) return;
  deferred = null;
  installPrompt.available = false;
  await e.prompt();
  if ((await e.userChoice).outcome === 'accepted') installPrompt.installed = true;
}
