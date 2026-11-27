// Generates data/partnumbers/index.json = { "files": [...] } from the pattern files in that folder.
// Usage: node scripts/build-pn-index.mjs
import { readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'partnumbers');
export async function buildIndex() {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json') && f !== 'index.json').sort();
  return JSON.stringify({ files }, null, 2) + '\n';
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await writeFile(join(dir, 'index.json'), await buildIndex());
  console.log('wrote data/partnumbers/index.json');
}
