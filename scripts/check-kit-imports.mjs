// The kit has no dependencies: every import in packages/kit/src must be a relative path inside it
// (tests may also import vitest).
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../packages/kit/src');
const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.ts')).map((f) => join(root, f));
const bad = [];
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  for (const [, spec] of source.matchAll(/(?:^|\n)\s*(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/g)) {
    if (spec === 'vitest' && file.endsWith('.test.ts')) continue;
    const inside = spec.startsWith('./') || spec.startsWith('../');
    if (!inside || !resolve(file, '..', spec).startsWith(root)) bad.push(`${relative(process.cwd(), file)}: ${spec}`);
  }
}
if (bad.length) {
  console.error('packages/kit imports from outside itself:\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log(`kit imports ok (${files.length} files)`);
