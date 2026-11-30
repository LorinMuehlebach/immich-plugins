// What a plugin's inject.js calls. With the loader on the page this registers with it; without
// one (the plugin's own standalone proxy) it starts the runtime bundled with the kit first.
// If two runtimes would start, the second plugin registers with the first one's.
import { startRuntime, type PluginDefinition } from './runtime.ts';

export { API_VERSION, DEFAULT_ORDER, MARKER_ATTR } from './runtime.ts';
export type { ClickContext, PluginDefinition, PluginLoader, SelectedAssets, SelectionButton, SelectionContext, ViewerButton, ViewerRoute } from './runtime.ts';

/** Adds the plugin's buttons to Immich's pages. False (and logged) when the definition can't be used. */
export function registerPlugin(def: PluginDefinition): boolean {
  const loader = window.__immichPluginLoader ?? startRuntime(def?.name ?? 'unknown');
  return loader.registerPlugin(def);
}

/** Asks `visible`/`href` again for this plugin's buttons (after its own state changed). */
export function refreshPlugin(name: string): void {
  window.__immichPluginLoader?.refresh(name);
}
