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
