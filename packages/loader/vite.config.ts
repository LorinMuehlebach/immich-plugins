// `vite build`                  -> dist/loader.js (minified, added to Immich's pages by the container)
// `vite build --mode userscript` -> dist/immich-plugins.user.js (readable, for Violentmonkey/Tampermonkey)
// `vite build --mode host`       -> dist/entrypoint.mjs (the container's Node entrypoint, one file)
import { defineConfig } from 'vite';

const USERSCRIPT_HEADER = `// ==UserScript==
// @name         immich-plugins
// @namespace    https://github.com/LorinMuehlebach/immich-plugins
// @version      0.2.0
// @description  Adds the buttons of the plugins installed in the immich-plugin-loader container to Immich's pages.
// @match        https://immich.example.com/*
// @grant        none
// @run-at       document-end
// ==/UserScript==
//
// Change the @match line above to your Immich address (keep the trailing /*). Immich must be
// reached through the immich-plugin-loader container (or a proxy that sends /immich-plugins/
// and the plugins' paths to it), because this script reads /immich-plugins/plugins.json.
`;

export default defineConfig(({ mode }) => {
  if (mode === 'host') {
    return {
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        target: 'node22',
        ssr: 'src/host/main.ts',
        rolldownOptions: { output: { entryFileNames: 'entrypoint.mjs' } },
      },
      ssr: { noExternal: true },
    };
  }
  const userscript = mode === 'userscript';
  return {
    build: {
      outDir: 'dist',
      emptyOutDir: !userscript,
      minify: !userscript,
      lib: {
        entry: 'src/main.ts',
        name: 'ImmichPluginsLoader',
        formats: ['iife'],
        fileName: () => (userscript ? 'immich-plugins.user.js' : 'loader.js'),
      },
      rolldownOptions: {
        output: userscript ? { banner: USERSCRIPT_HEADER } : {},
      },
    },
  };
});
