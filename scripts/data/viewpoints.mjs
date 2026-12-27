// Searches camera spots east of Llyn Llydaw (phase 1 look development). For each spot it reports
// how much of the lake is visible, the summit's elevation and bearing, and whether Yr Wyddfa
// looks higher than Y Lliwedd and Crib Goch ("lead" > 0). Used to choose the knoll viewpoint
// in src/scene/look.ts. Reads scripts/data/terrain/terrain.{bin,json}.
// Usage: npm run data:viewpoints
import { readFileSync } from 'node:fs';

const meta = JSON.parse(readFileSync('scripts/data/terrain/terrain.json', 'utf8'));
const buf = readFileSync('scripts/data/terrain/terrain.bin');
const { cols, east0, north0, cell } = meta;
const n = cols * meta.rows;
const h = new Float32Array(n);
for (let k = 0; k < n; k++) h[k] = buf.readInt16LE(k * 2) / 10;
const mask = buf.subarray(n * 2);
const H = (e, no) => h[Math.floor((no - north0) / cell) * cols + Math.floor((e - east0) / cell)];

const peaks = {
  wyddfa: { e: 260950, n: 354350 },
  lliwedd: { e: 262230, n: 353300 },
  cribgoch: { e: 262600, n: 355200 },
};
// Snap each peak to the highest cell within 150 m.
for (const p of Object.values(peaks)) {
  p.h = -1;
  for (let de = -150; de <= 150; de += 50) {
    for (let dn = -150; dn <= 150; dn += 50) {
      const v = H(p.e + de, p.n + dn);
      if (v > p.h) Object.assign(p, { h: v, be: p.e + de, bn: p.n + dn });
    }
  }
}

function visible(e0, n0, z0, e1, n1, z1) {
  const d = Math.hypot(e1 - e0, n1 - n0);
  const steps = Math.ceil(d / 25);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    if (H(e0 + (e1 - e0) * t, n0 + (n1 - n0) * t) > z0 + (z1 - z0) * t + 1) return false;
  }
  return true;
}

const lakeCells = [];
for (let k = 0; k < n; k++) {
  if (mask[k] === 1) lakeCells.push([east0 + (k % cols) * cell + 25, north0 + Math.floor(k / cols) * cell + 25]);
}
const level = meta.lakes[0].level;
const angle = (e, no, z, p) => (Math.atan2(p.h - z, Math.hypot(p.be - e, p.bn - no)) * 180) / Math.PI;
const bearing = (e, no, p) => ((Math.atan2(p.be - e, p.bn - no) * 180) / Math.PI + 360) % 360;

const rows = [];
for (let e = 263300; e <= 265000; e += 100) {
  for (let no = 353900; no <= 355300; no += 100) {
    if (mask[Math.floor((no - north0) / cell) * cols + Math.floor((e - east0) / cell)]) continue;
    for (const eye of [2, 15]) {
      const g = H(e, no);
      const z = g + eye;
      const w = peaks.wyddfa;
      if (!visible(e, no, z, w.be, w.bn, w.h)) continue;
      const lead = angle(e, no, z, w) - Math.max(angle(e, no, z, peaks.lliwedd), angle(e, no, z, peaks.cribgoch));
      const seen = lakeCells.filter(([le, ln]) => visible(e, no, z, le, ln, level)).length;
      rows.push({
        e,
        no,
        eye,
        aboveLake: Math.round(g - level),
        lake: +(seen / lakeCells.length).toFixed(2),
        summitElev: +angle(e, no, z, w).toFixed(1),
        lead: +lead.toFixed(1),
        bWyddfa: Math.round(bearing(e, no, w)),
        bLliwedd: Math.round(bearing(e, no, peaks.lliwedd)),
        bCribGoch: Math.round(bearing(e, no, peaks.cribgoch)),
      });
    }
  }
}
console.log('Best lead with more than 10% of Llydaw visible:');
console.table(rows.filter((r) => r.lake > 0.1).sort((a, b) => b.lead - a.lead).slice(0, 12));
