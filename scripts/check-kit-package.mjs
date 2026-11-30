// Checks the npm package build/kit-package (node scripts/build-kit-package.mjs first) the way a
// plugin uses it: packs it, installs the tarball into an empty project, type-checks a consumer
// with `bundler` and `nodenext` module resolution, and runs the DOM-free modules in Node.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pkgDir = join(root, 'build/kit-package');
const tsc = join(root, 'node_modules/.bin/tsc');
const work = mkdtempSync(join(tmpdir(), 'kit-package-'));

function run(cmd, args, cwd = work) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed:\n${r.stdout}${r.stderr}`);
    process.exit(1);
  }
  return r.stdout;
}

try {
  const packed = JSON.parse(run('npm', ['pack', pkgDir, '--json', '--pack-destination', work]))[0];
  const files = packed.files.map((f) => f.path).sort();
  const unexpected = files.filter((f) => !/^(README\.md|LICENSE|package\.json|[a-z]+\.(js|d\.ts))$/.test(f));
  if (unexpected.length) throw new Error(`unexpected files in the package: ${unexpected.join(', ')}`);
  console.log(`${packed.name}@${packed.version}: ${files.length} files, ${packed.size} bytes packed`);

  writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
  run('npm', ['install', join(work, packed.filename), '--no-audit', '--no-fund', '--ignore-scripts', '--offline']);

  writeFileSync(
    join(work, 'consumer.ts'),
    `import { registerPlugin, type ViewerButton } from '@immich-frontend-plugins/kit/register';
import { checkManifest } from '@immich-frontend-plugins/kit/manifest';
import { openPluginPage } from '@immich-frontend-plugins/kit/pwa';
import { withHandoff } from '@immich-frontend-plugins/kit/handoff';
import { parseViewerRoute, withParams } from '@immich-frontend-plugins/kit/routes';
import { getAsset, memoize } from '@immich-frontend-plugins/kit/immich';
import { serviceAvailable } from '@immich-frontend-plugins/kit/services';
import { ACTIONS_SELECTOR } from '@immich-frontend-plugins/kit/dom';
import { createRuntime } from '@immich-frontend-plugins/kit/runtime';
import { selectedIds } from '@immich-frontend-plugins/kit/selection';

const asset = memoize((id: string) => getAsset(id));
const button: ViewerButton = { id: 'open', label: 'Open', icon: 'M0', visible: async (r) => (await asset(r.assetId))?.type === 'IMAGE', href: (r) => withParams('/p/', { asset: r.assetId }) };
export const ok: boolean = registerPlugin({ name: 'p', apiVersion: 1, viewerButtons: [button], selectionButtons: [{ id: 's', label: 'S', icon: 'M0', onClick: (sel, ctx) => openPluginPage(withHandoff('/p/', 'x', 'p.handoff.', sel), { newTab: ctx.newTab }) }] });
export const route = parseViewerRoute('/photos/0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0');
export const check = checkManifest({});
export const svc: Promise<boolean | null> = serviceAvailable('p', 's');
export const used = [ACTIONS_SELECTOR, createRuntime, selectedIds];
// @ts-expect-error: the types must catch a wrong apiVersion type
registerPlugin({ name: 'p', apiVersion: '1' });
`,
  );
  const base = { strict: true, noEmit: true, target: 'ES2022', lib: ['ES2023', 'DOM', 'DOM.Iterable'], types: [], skipLibCheck: false };
  for (const [name, options] of [
    ['bundler', { module: 'ESNext', moduleResolution: 'bundler' }],
    ['nodenext', { module: 'NodeNext', moduleResolution: 'NodeNext' }],
  ]) {
    writeFileSync(join(work, `tsconfig.${name}.json`), JSON.stringify({ compilerOptions: { ...base, ...options }, files: ['consumer.ts'] }));
    run(tsc, ['-p', `tsconfig.${name}.json`]);
    console.log(`types ok with moduleResolution ${name}`);
  }

  writeFileSync(
    join(work, 'run.mjs'),
    `import { checkManifest } from '@immich-frontend-plugins/kit/manifest';
import { parseViewerRoute } from '@immich-frontend-plugins/kit/routes';
const m = checkManifest({ manifestVersion: 1, apiVersion: 1, name: 'p', title: 'P', version: '1', inject: 'inject.js', immich: ['3.4'] });
const r = parseViewerRoute('/albums/11111111-2222-3333-4444-555555555555/photos/0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0');
if (!m.ok || r?.context !== 'album:11111111-2222-3333-4444-555555555555') { console.error(m, r); process.exit(1); }
console.log('runs in Node');
`,
  );
  console.log(run('node', ['run.mjs']).trim());
  console.log(`kit package ok (${readdirSync(join(work, 'node_modules/@immich-frontend-plugins/kit')).length} files installed)`);
} catch (err) {
  console.error(String(err));
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
