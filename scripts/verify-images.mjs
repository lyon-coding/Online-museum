#!/usr/bin/env node
// Verifies every painting against the Wikimedia Commons API and writes the
// confirmed images to data/images.json. The museum then loads instantly from
// that file instead of querying Commons in each visitor's browser.
//
//   node scripts/verify-images.mjs            # resolve everything, write data/images.json
//   node scripts/verify-images.mjs --dry-run  # only print the report
//   node scripts/verify-images.mjs --pin      # also save the confirmed file names to js/data/confirmed.js
//
// Paintings that cannot be confirmed are written as null and are not shown. If many paintings
// confirmed earlier are suddenly missing, the run is not trusted and nothing is written.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ARTISTS } from '../js/data/artists.js';
import { CONFIRMED } from '../js/data/confirmed.js';
import { resolveImages, paintingKey, allPaintings } from '../js/images.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dry = process.argv.includes('--dry-run');
const headers = { 'User-Agent': 'OnlineMuseum/1.0 (https://github.com/lyon-coding/online-museum; image verification script)' };

const total = ARTISTS.reduce((s, a) => s + allPaintings(a).length, 0);
let requests = 0;
console.log(`Resolving ${total} paintings on Wikimedia Commons…`);
const { images, errors } = await resolveImages(ARTISTS, {
  headers,
  concurrency: 1,
  attempts: 6,
  maxWait: 60,
  onRequest: () => requests++,
  onProgress: (n, t) => process.stdout.write(`\r  ${n}/${t}`),
  onError: (e) => console.error('\n  request failed:', e.message)
});
console.log(`\n${requests} API requests, ${errors} errors.\n`);

let shown = 0;
for (const a of ARTISTS) {
  const rows = allPaintings(a).map((p) => ({ p, info: images[paintingKey(a.id, p)] }));
  const ok = rows.filter((r) => r.info).length;
  shown += ok;
  console.log(`${a.name} — ${ok}/${rows.length}`);
  for (const r of rows) console.log(`   ${r.info ? '✓' : '✗'} ${r.p.date.padEnd(10)} ${r.p.title}${r.info ? `  ←  ${r.info.file}` : '  (not on Commons, hidden)'}`);
}
console.log(`\n${shown} of ${total} paintings confirmed.`);

if (errors) console.log('Some requests failed; paintings they were for stay hidden until the next run.');
const lost = Object.keys(CONFIRMED).filter((k) => !images[k]);
if (lost.length) console.log(`No longer found although confirmed earlier: ${lost.join('; ')}`);
if (lost.length > 10) {
  // Files do disappear from Commons, but not by the dozen: something is wrong with this run.
  console.error('Too many confirmed paintings are missing; not writing data/images.json.');
  process.exit(1);
}
if (process.argv.includes('--pin') && !errors) {
  const rows = Object.entries(images).filter(([, v]) => v).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v.file)}`);
  const file = path.join(root, 'js', 'data', 'confirmed.js');
  const head = (await readFile(file, 'utf8')).split('export const')[0].replace(/\(\d+ of them\)/, `(${rows.length} of them)`);
  await writeFile(file, `${head}export const CONFIRMED = {\n${rows.join(',\n')}\n};\n`);
  console.log(`Pinned ${rows.length} file names.`);
}
if (!dry) {
  await mkdir(path.join(root, 'data'), { recursive: true });
  const out = { generated: new Date().toISOString(), source: 'Wikimedia Commons API', images };
  await writeFile(path.join(root, 'data', 'images.json'), JSON.stringify(out, null, 1) + '\n');
  console.log('Wrote data/images.json');
}
