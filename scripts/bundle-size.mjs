// Reports the gzipped size of each JS chunk in dist/_astro and checks the scene budget
// (scene JavaScript under 450 KB compressed).
// Run after `npm run build`. Usage: npm run size
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const DIR = 'dist/_astro';
const BUDGET_KB = 450;
// The trail view (src/trails/trail-view.ts) loads on its own, only on an activity page: its own budgets
//.
const TRAIL_VIEW = /^trail-view\./;
const TRAIL_VIEW_KB = 25;
const TRAIL_DATA_KB = 60;

let total = 0;
let trailView = 0;
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.js'))) {
  const raw = readFileSync(`${DIR}/${file}`);
  const gz = gzipSync(raw, { level: 9 }).length;
  if (TRAIL_VIEW.test(file)) trailView += gz;
  else total += gz;
  console.log(`${file.padEnd(36)} ${(raw.length / 1024).toFixed(0).padStart(6)} KB raw ${(gz / 1024).toFixed(0).padStart(5)} KB gz`);
}
const totalKb = total / 1024;
console.log(`Scene total ${totalKb.toFixed(0)} KB gz (budget ${BUDGET_KB} KB)`);
if (totalKb > BUDGET_KB) {
  console.error('Over the scene JavaScript budget.');
  process.exitCode = 1;
}

// The trail view, then each trail: its relief as it is (Cloudflare doesn't compress an unknown binary
// type) and its route gzipped.
const viewKb = trailView / 1024;
console.log(`Trail view: ${viewKb.toFixed(1)} KB gz (budget ${TRAIL_VIEW_KB} KB)`);
if (viewKb === 0 || viewKb > TRAIL_VIEW_KB) {
  console.error(viewKb === 0 ? 'No trail-view chunk: it has been bundled into another script.' : 'Over the trail view budget.');
  process.exitCode = 1;
}
for (const file of readdirSync('dist/trails').filter((f) => f.endsWith('.json'))) {
  const route = gzipSync(readFileSync(`dist/trails/${file}`), { level: 9 }).length;
  const kb = (route + readFileSync(`dist/trails/${file.replace('.json', '.bin')}`).length) / 1024;
  console.log(`Trail ${file.replace('.json', '')}: ${kb.toFixed(0)} KB (budget ${TRAIL_DATA_KB} KB)`);
  if (kb > TRAIL_DATA_KB) {
    console.error('Over the trail data budget.');
    process.exitCode = 1;
  }
}

// First load (initial HTML, CSS and poster image under 250 KB): a page's HTML and the
// stylesheets it links, gzipped, plus the larger poster (a browser fetches one, AVIF first) and,
// on the landing, the larger signpost cut-out.
// Checked for the landing (ground posters), an item page (sky posters, and a panel's HTML) and
// the plain view (no poster, and no scene script at all: PG-4).
const FIRST_LOAD_KB = 250;
const gz = (f) => gzipSync(readFileSync(f), { level: 9 }).length;
const firstLoad = (label, page, prefix) => {
  const html = readFileSync(page, 'utf8');
  const css = [...html.matchAll(/href="(\/_astro\/[^"]+\.css)"/g)].map((m) => `dist${m[1]}`);
  const larger = (files) => Math.max(...files.map((f) => readFileSync(f).length));
  // On the ground, the signpost's cut-out comes with the poster (it is not in the ground posters).
  const poster =
    prefix === null
      ? 0
      : larger(['landscape', 'portrait'].map((n) => `dist/poster/${prefix}${n}.avif`)) +
        (prefix === '' ? larger(['landscape', 'portrait'].map((n) => `dist/poster/sign-${n}.webp`)) : 0);
  const kb = (gz(page) + css.reduce((s, f) => s + gz(f), 0) + poster) / 1024;
  console.log(`First load, ${label}: ${kb.toFixed(0)} KB (HTML, ${css.length} CSS${prefix === null ? '' : ', poster'}; budget ${FIRST_LOAD_KB} KB)`);
  if (kb > FIRST_LOAD_KB) {
    console.error(`Over the first-load budget (${label}).`);
    process.exitCode = 1;
  }
  return html;
};
const opening = firstLoad('opening page', 'dist/index.html', null);
firstLoad('landing', 'dist/night.html', '');
firstLoad('item page', 'dist/research/formality-bias.html', 'sky-');
const plain = ['dist/plain.html', 'dist/plain/hobbies.html'].map((f) => firstLoad('plain view', f, null)).join('');
if (/<script[^>]*\ssrc=|type="module"|<canvas|astro-island/.test(opening + plain)) {
  console.error('The opening page or the plain view loads a script or the scene (PG-4: no WebGL, no client JavaScript).');
  process.exitCode = 1;
}
