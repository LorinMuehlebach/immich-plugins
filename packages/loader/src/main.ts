import { load } from './loader.ts';

declare global {
  interface Window {
    __immichPluginsLoaded?: boolean;
  }
}

// Once per page, even if both the container and a userscript add the loader.
if (!window.__immichPluginsLoaded) {
  window.__immichPluginsLoaded = true;
  void load();
}
