// Reports the gzipped size of each JS chunk in dist/_astro and checks the scene budget
// (scene JavaScript under 450 KB compressed).
// Run after `npm run build`. Usage: npm run size
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const DIR = 'dist/_astro';
const BUDGET_KB = 450;

let total = 0;
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.js'))) {
  const raw = readFileSync(`${DIR}/${file}`);
  const gz = gzipSync(raw, { level: 9 }).length;
  total += gz;
  console.log(`${file.padEnd(36)} ${(raw.length / 1024).toFixed(0).padStart(6)} KB raw ${(gz / 1024).toFixed(0).padStart(5)} KB gz`);
}
const totalKb = total / 1024;
console.log(`Total ${totalKb.toFixed(0)} KB gz (budget ${BUDGET_KB} KB)`);
if (totalKb > BUDGET_KB) {
  console.error('Over the scene JavaScript budget.');
  process.exitCode = 1;
}

// First load (initial HTML, CSS and poster image under 250 KB): a page's HTML and the
// stylesheets it links, gzipped, plus the larger poster (a browser fetches one, AVIF first).
// Checked for the landing (ground posters) and an item page (sky posters, and a panel's HTML).
const FIRST_LOAD_KB = 250;
const gz = (f) => gzipSync(readFileSync(f), { level: 9 }).length;
const firstLoad = (label, page, prefix) => {
  const html = readFileSync(page, 'utf8');
  const css = [...html.matchAll(/href="(\/_astro\/[^"]+\.css)"/g)].map((m) => `dist${m[1]}`);
  const poster = Math.max(...['landscape', 'portrait'].map((n) => readFileSync(`dist/poster/${prefix}${n}.avif`).length));
  const kb = (gz(page) + css.reduce((s, f) => s + gz(f), 0) + poster) / 1024;
  console.log(`First load, ${label}: ${kb.toFixed(0)} KB (HTML, ${css.length} CSS, poster; budget ${FIRST_LOAD_KB} KB)`);
  if (kb > FIRST_LOAD_KB) {
    console.error(`Over the first-load budget (${label}).`);
    process.exitCode = 1;
  }
};
firstLoad('landing', 'dist/index.html', '');
firstLoad('item page', 'dist/research/formality-bias/index.html', 'sky-');
