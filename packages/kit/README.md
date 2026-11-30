# @immich-frontend-plugins/kit

The browser code for frontend plugins for [Immich](https://immich.app): plugins that run on
Immich's own address, under their own path, and add buttons to Immich's pages. They are installed
with [immich-plugin-loader](https://github.com/LorinMuehlebach/immich-plugins).

```ts
import { registerPlugin } from '@immich-frontend-plugins/kit/register';
import { withParams } from '@immich-frontend-plugins/kit/routes';

registerPlugin({
  name: 'my-plugin',
  apiVersion: 1,
  viewerButtons: [
    { id: 'open', label: 'Open in My plugin', icon: 'M12,2L2,22H22Z', href: (route) => withParams('/my-plugin/', { asset: route.assetId }) },
  ],
});
```

| Module | What |
|---|---|
| `register` | `registerPlugin`, `refreshPlugin` and the button types |
| `pwa` | `openPluginPage`, `isInstalledApp` |
| `handoff` | `withHandoff`, `takeHandoff`, `parseHandoff`: selections handed to your page |
| `routes` | `parseViewerRoute`, `pageContext`, `isSafeReturnPath`, `withParams` |
| `immich` | `getAsset`, `getAssetMetadataValue`, `getJson`, `memoize` |
| `manifest` | `checkManifest`, `parseManifest` for `plugin.json` |
| `services` | `serviceAvailable` and the `plugins.json` types |
| `dom` | Immich's selectors, with the versions they were checked against |
| `runtime` | the loader runtime itself (`registerPlugin` starts it when no loader is on the page) |

- [Writing a plugin](https://github.com/LorinMuehlebach/immich-plugins/blob/main/docs/writing-a-plugin.md)
- [The plugin contract](https://github.com/LorinMuehlebach/immich-plugins/blob/main/docs/plugin-contract.md)

The kit has no dependencies. Plugins bundle it into their `inject.js`.

AGPL-3.0-only.
