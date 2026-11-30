// loader.js: the one script the loader container adds to Immich's pages (and, with a userscript
// header, immich-plugins.user.js). It starts the runtime (one observer, history hooks and fetch
// wrapper for all plugins) and adds each working plugin's inject.js, which calls registerPlugin.
import { injectUrl } from '@immich-frontend-plugins/kit/manifest';
import { startRuntime } from '@immich-frontend-plugins/kit/runtime';
import { updateMenuLink } from './menu.ts';
import { PLUGINS_JSON_URL, type PluginsFile } from '@immich-frontend-plugins/kit/services';

const LOG = '[immich-plugins]';

/** The scripts to add: one per plugin that is `ok` and has an `inject`. */
export function injectScripts(file: PluginsFile | null): { name: string; src: string }[] {
  const scripts: { name: string; src: string }[] = [];
  for (const p of file?.plugins ?? []) {
    if (p.status !== 'ok' || !p.manifest || p.manifest.name !== p.name) continue;
    const url = injectUrl(p.manifest);
    if (!url) continue;
    // The version keeps a cached copy from outliving an update.
    scripts.push({ name: p.name, src: `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(p.manifest.version)}` });
  }
  return scripts;
}

/** Adds the scripts. Each is its own <script>: one that fails to load or throws doesn't stop the rest. */
export function addScripts(scripts: { name: string; src: string }[]): void {
  for (const { name, src } of scripts) {
    if (document.querySelector(`script[data-immich-plugin-script="${name}"]`)) continue;
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.immichPluginScript = name;
    script.addEventListener('error', () => console.error(`${LOG} ${name}: could not load ${src}`));
    document.head.append(script);
  }
}

export async function load(fetchImpl: typeof fetch = fetch): Promise<void> {
  startRuntime('loader', { onUpdate: updateMenuLink });
  let file: PluginsFile | null = null;
  try {
    const res = await fetchImpl(PLUGINS_JSON_URL, { credentials: 'same-origin', cache: 'no-cache' });
    if (res.ok) file = (await res.json()) as PluginsFile;
    else console.error(`${LOG} ${PLUGINS_JSON_URL}: HTTP ${res.status}`);
  } catch (err) {
    console.error(`${LOG} ${PLUGINS_JSON_URL}`, err);
  }
  addScripts(injectScripts(file));
}
