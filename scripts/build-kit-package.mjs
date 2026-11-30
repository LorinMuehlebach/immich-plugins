// Builds the npm package of @immich-frontend-plugins/kit in build/kit-package/: JavaScript and
// .d.ts compiled from packages/kit/src, a package.json whose exports point at them, the README
// and the licence. In this repository (and through the plugins' file: links) the kit is used as
// TypeScript source; only this copy is published (.github/workflows/kit.yml):
//   node scripts/build-kit-package.mjs
//   npm publish ./build/kit-package --access public
import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const kit = join(root, 'packages/kit');
const out = join(root, 'build/kit-package');

rmSync(out, { recursive: true, force: true });
const tsc = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', join(kit, 'tsconfig.build.json')], { stdio: 'inherit' });
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

// tsc rewrites "./x.ts" to "./x.js" in JavaScript but not in declarations.
for (const f of readdirSync(out).filter((f) => f.endsWith('.d.ts'))) {
  const path = join(out, f);
  writeFileSync(path, readFileSync(path, 'utf8').replace(/(from\s+['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.js$2'));
}

const source = JSON.parse(readFileSync(join(kit, 'package.json'), 'utf8'));
const exports = {};
for (const [sub, target] of Object.entries(source.exports)) {
  const name = target.replace(/^\.\/src\//, './').replace(/\.ts$/, '');
  exports[sub] = { types: `${name}.d.ts`, default: `${name}.js` };
}
const pkg = {
  name: source.name,
  version: source.version,
  description: source.description,
  license: source.license,
  type: 'module',
  sideEffects: false,
  exports,
  repository: { type: 'git', url: 'git+https://github.com/LorinMuehlebach/immich-plugins.git', directory: 'packages/kit' },
  homepage: 'https://github.com/LorinMuehlebach/immich-plugins/blob/main/docs/writing-a-plugin.md',
  bugs: 'https://github.com/LorinMuehlebach/immich-plugins/issues',
  keywords: ['immich', 'immich-plugin', 'plugin'],
};
writeFileSync(join(out, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
copyFileSync(join(kit, 'README.md'), join(out, 'README.md'));
copyFileSync(join(root, 'LICENSE'), join(out, 'LICENSE'));
console.log(`${pkg.name}@${pkg.version} in ${out}`);
