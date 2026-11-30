// Immich 3.4.0's toolbars, as rendered, cut down to what the kit reads. From
// web/src/lib/components/asset-viewer/AssetViewerNavBar.svelte,
// web/src/lib/components/shared-components/ControlAppBar.svelte,
// web/src/lib/components/timeline/AssetSelectControlBar.svelte and @immich/ui 0.91 ControlBar /
// IconButton / Icon. Update together with dom.ts when Immich's markup changes.

const BUTTON_CLASS =
  'flex items-center justify-center rounded-full outline-offset-2 transition-colors h-12 w-12 bg-transparent text-light hover:bg-light/10';

const icon = (d: string) =>
  `<svg width="60%" height="60%" viewBox="0 0 24 24" class="" stroke="transparent" stroke-width="2" role="img" aria-hidden="true"><path d="${d}" fill="currentColor"></path></svg>`;

const button = (label: string) => `<button type="button" class="${BUTTON_CLASS}" aria-label="${label}" title="${label}">${icon('M0,0H24V24H0Z')}</button>`;

/** The asset viewer's top bar. */
export const viewerNavBar = (loading = false) => `
<div class="relative isolate flex h-16 place-items-center justify-between px-3">
  <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-24 bg-black/40"></div>
  <div class="dark">${button('Go back')}</div>
  <div class="dark -m-1 flex items-center gap-2 overflow-x-auto p-1 *:shrink-0" data-testid="asset-viewer-navbar-actions">
    ${loading ? '<div role="status" aria-label="Loading"><span></span></div>' : ''}
    ${button('Share')}
    ${button('Info')}
    ${button('Favorite')}
    ${button('Edit')}
    ${button('Delete')}
    ${button('More')}
  </div>
</div>`;

/** The toolbar shown while `count` assets are selected. */
export const selectionControlBar = (count: number) => `
<div class="absolute top-0 w-full bg-transparent p-2" data-testid="control-bar">
  <nav class="flex h-16 items-center gap-2 rounded-full px-4">
    <div class="flex max-w-full items-center gap-2">
      ${button('Close')}
      <div class="flex flex-col truncate">
        <div class="font-medium text-primary">
          <p class="block sm:hidden">${count}</p>
          <p class="hidden sm:block">${count} Selected</p>
        </div>
      </div>
    </div>
    <div class="flex grow items-center gap-2"></div>
    <div class="flex shrink-0 ms-auto items-center gap-2">
      ${button('Share')}
      ${button('Favorite')}
      ${button('Add to album')}
      ${button('Delete')}
      ${button('More')}
    </div>
  </nav>
</div>`;

/** A thumbnail in the timeline. */
export const thumbnail = (id: string, selected: boolean) =>
  `<div data-thumbnail-focus-container data-asset="${id}" data-selected="${selected}" tabindex="0"><img alt=""></div>`;
