import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAMERA_GROUND, decodeTerrain, gridToWorld, heightAt, LAKES, WORLD_ORIGIN, type TerrainMeta } from '../src/scene/data/terrain';
import { compositionFor, LOOK } from '../src/scene/look';

const meta = JSON.parse(readFileSync('scripts/data/terrain/terrain.json', 'utf8')) as TerrainMeta;
const bin = readFileSync('scripts/data/terrain/terrain.bin');
const terrain = decodeTerrain(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), meta);

describe('terrain data (LS-2, OS Terrain 50)', () => {
  it('decodes to the grid size in terrain.json', () => {
    expect(terrain.heights.length).toBe(meta.cols * meta.rows);
    expect(terrain.mask.length).toBe(meta.cols * meta.rows);
  });

  it('puts Yr Wyddfa summit (1085 m, SH 6097 5438) at the highest point, within the 50 m grid', () => {
    const summit = heightAt(terrain, 260975, 354375);
    expect(summit).toBeGreaterThan(1070);
    expect(summit).toBeLessThanOrEqual(1085);
    expect(terrain.heights.reduce((a, b) => Math.max(a, b), 0)).toBeLessThanOrEqual(1085);
  });

  it('finds Llyn Llydaw at about 0.44 km² near 429 m', () => {
    const llydaw = meta.lakes.find((l) => l.name === 'Llyn Llydaw');
    expect(llydaw?.level).toBeCloseTo(428.8, 0);
    expect(((llydaw?.cells ?? 0) * meta.cell * meta.cell) / 1e6).toBeGreaterThan(0.35);
    expect(((llydaw?.cells ?? 0) * meta.cell * meta.cell) / 1e6).toBeLessThan(0.55);
  });

  it('maps the grid to the world frame with north along -z', () => {
    expect(gridToWorld(WORLD_ORIGIN.east, WORLD_ORIGIN.north)).toEqual({ x: 0, z: -0 });
    expect(gridToWorld(WORLD_ORIGIN.east + 100, WORLD_ORIGIN.north + 100)).toEqual({ x: 100, z: -100 });
  });

  it('keeps both camera positions on land above Glaslyn, inside the terrain window', () => {
    const glaslyn = meta.lakes.find((l) => l.name === 'Glaslyn');
    expect(glaslyn).toBeDefined();
    for (const c of [LOOK.landscape, LOOK.portrait]) {
      expect(c.east).toBeGreaterThan(meta.east0);
      expect(c.east).toBeLessThan(meta.east0 + meta.cols * meta.cell);
      const ground = heightAt(terrain, c.east, c.north);
      expect(ground).toBeGreaterThan(glaslyn?.level ?? Infinity);
      expect(ground, 'the height the scene uses, and ground.py drew from').toBeCloseTo(CAMERA_GROUND, 2);
    }
  });

  it('gives the scene the lakes of the grid', () => {
    for (const lake of LAKES) {
      const known = meta.lakes.find((l) => l.name === lake.name);
      expect(lake.level).toBe(known?.level);
      const cells = [...terrain.mask.keys()].filter((k) => terrain.mask[k] === known?.id);
      const east = cells.map((k) => meta.east0 + (k % meta.cols) * meta.cell);
      const north = cells.map((k) => meta.north0 + Math.floor(k / meta.cols) * meta.cell);
      expect([Math.min(...east), Math.max(...east) + meta.cell]).toEqual([lake.east0, lake.east1]);
      expect([Math.min(...north), Math.max(...north) + meta.cell]).toEqual([lake.north0, lake.north1]);
    }
  });
});

describe('compositions', () => {
  it('uses the portrait camera below aspect 1 and landscape otherwise', () => {
    expect(compositionFor(LOOK, 390 / 844)).toBe(LOOK.portrait);
    expect(compositionFor(LOOK, 1440 / 900)).toBe(LOOK.landscape);
  });
});
