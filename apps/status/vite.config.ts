// `vite build` -> dist/ (index.html and hashed assets), served by the loader at /immich-plugins/.
// `npm run dev -w @immich-plugins/status` with LOADER_URL (default the e2e loader) to try it.
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

const loader = process.env.LOADER_URL ?? 'http://127.0.0.1:8095';

export default defineConfig({
  base: '/immich-plugins/',
  plugins: [svelte()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 5175,
    proxy: {
      '/immich-plugins/plugins.json': loader,
      '/manifest.json': loader,
      '/api': loader,
    },
  },
});
