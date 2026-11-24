/** The mountain: one mesh from the OS Terrain 50 grid, shaded by shaders/terrain.ts. */
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { gridToWorld, type Terrain } from '../data/terrain';
import { terrainColor, terrainPosition } from '../shaders/terrain';
import type { Uniforms } from '../shaders/uniforms';

/** Metres the lake-bed cells are lowered under the water plane. */
const LAKE_BED_DEPTH = 4;

export function buildTerrain(t: Terrain, u: Uniforms): Mesh {
  const { cols, rows, east0, north0, cell } = t.meta;
  const positions = new Float32Array(cols * rows * 3);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const w = gridToWorld(east0 + (i + 0.5) * cell, north0 + (j + 0.5) * cell);
      positions[k * 3] = w.x;
      // Sink lake beds below the water plane so the two surfaces never z-fight.
      positions[k * 3 + 1] = (t.heights[k] ?? 0) - (t.mask[k] ? LAKE_BED_DEPTH : 0);
      positions[k * 3 + 2] = w.z;
    }
  }
  // Two triangles per cell, counter-clockwise seen from above.
  const index = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let n = 0;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      index.set([a, b, d, a, d, c], n);
      n += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeVertexNormals();

  const material = new MeshBasicNodeMaterial();
  material.positionNode = terrainPosition(u);
  material.colorNode = terrainColor(u);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
