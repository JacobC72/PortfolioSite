// The landing's signpost plate (LS-6): cuts the fingerpost out of a generated image on a flat
// background and writes it with alpha to data/raw/signpost/. Then scripts/data/signpost.py finishes it
// into public/scene/signpost.webp, which the scene draws as a card in the foreground; the HTML text is
// fitted onto its blank boards (src/scene/signpost.ts).
//
// Keying: the background is one flat colour (taken from the border), but the darkest wood is
// close to it, so a plain colour key would punch holes in the post. Instead, pixels far from the
// background colour are subject; near ones are background only if they connect to the image's
// border (a flood fill), so dark patches inside the wood stay solid.
//
// Usage: npm run data:signpost [source.png]
// The source images are generated (Higgsfield) and kept out of git in docs/signpost/.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const SOURCE = process.argv[2] ?? 'docs/signpost/739934c6-2e04-4466-b99f-c56db34cc30c.png';
const OUT = 'data/raw/signpost/cutout.webp';

/** Boxes (source pixels) forced to background: the generator's watermark, and a stray stub of
 * the bottom arm poking out right of the post. Edit these when the source image changes. */
const CLEAR = [
  { x0: 600, y0: 1105, x1: 896, y1: 1175 },
  { x0: 497, y0: 765, x1: 580, y1: 892 },
];
/** Extra flood-fill seeds (source pixels) for background enclosed by the subject: inside the
 * lantern's wire handle. */
const HOLES = [{ x: 745, y: 525 }];
/** Colour distance (0–441) below which a pixel can be background, and above which it is subject. */
const NEAR = 9;
const FAR = 22;

await mkdir('data/raw/signpost', { recursive: true });
const { data, info } = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const at = (x, y) => (y * w + x) * 3;

// Background colour: the median of the border pixels.
const border = [];
for (let x = 0; x < w; x++) border.push(at(x, 0), at(x, h - 1));
for (let y = 0; y < h; y++) border.push(at(0, y), at(w - 1, y));
const median = (c) => border.map((i) => data[i + c]).sort((a, b) => a - b)[border.length >> 1];
const bg = [median(0), median(1), median(2)];

// Soft alpha from the colour distance.
const soft = new Float32Array(w * h);
for (let p = 0; p < w * h; p++) {
  const i = p * 3;
  const d = Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]);
  const t = Math.min(1, Math.max(0, (d - NEAR) / (FAR - NEAR)));
  soft[p] = t * t * (3 - 2 * t);
}
for (const b of CLEAR) for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) soft[y * w + x] = 0;

// Flood fill the background from the border through pixels that are mostly background.
const outside = new Uint8Array(w * h);
const stack = [];
const push = (x, y) => {
  const p = y * w + x;
  if (!outside[p] && soft[p] < 0.5) {
    outside[p] = 1;
    stack.push(p);
  }
};
for (let x = 0; x < w; x++) {
  push(x, 0);
  push(x, h - 1);
}
for (let y = 0; y < h; y++) {
  push(0, y);
  push(w - 1, y);
}
for (const s of HOLES) push(s.x, s.y);
while (stack.length) {
  const p = stack.pop();
  const x = p % w;
  const y = (p - x) / w;
  if (x > 0) push(x - 1, y);
  if (x < w - 1) push(x + 1, y);
  if (y > 0) push(x, y - 1);
  if (y < h - 1) push(x, y + 1);
}

// Inside the subject: solid. Outside: the soft edge, where it touches the subject.
const alpha = Buffer.alloc(w * h);
for (let p = 0; p < w * h; p++) alpha[p] = Math.round((outside[p] ? soft[p] : 1) * 255);
// A light blur softens the cut edge to about a pixel, like a lens would.
const matte = await sharp(alpha, { raw: { width: w, height: h, channels: 1 } }).median(3).blur(0.6).extractChannel(0).raw().toBuffer();

const out = await sharp(data, { raw: { width: w, height: h, channels: 3 } })
  .joinChannel(matte, { raw: { width: w, height: h, channels: 1 } })
  .webp({ quality: 86, alphaQuality: 90, effort: 6 })
  .toFile(OUT);
console.log(`${OUT}: ${out.width}×${out.height}, ${(out.size / 1024).toFixed(0)} KB (background rgb ${bg.join(', ')})`);
