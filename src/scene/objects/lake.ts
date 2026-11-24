/**
 * Lakes: one flat plane per lake at its water level, covering the lake's mask plus a margin.
 * The terrain hides the plane wherever the ground is higher, so the shoreline follows the
 * real height data rather than the blocky 50 m mask.
 *
 * `reflectionScale` > 0 gives the lake in view (Glaslyn) a planar reflection rendered at that
 * fraction of the screen resolution; 0 reflects the sky only. Other lakes always reflect the
 * sky only (they are out of frame, so a second reflection pass would be wasted).
 */
import { Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { reflector } from 'three/tsl';
import { gridToWorld, type Terrain } from '../data/terrain';
import { lakeColor } from '../shaders/lake';
import { terrainPosition } from '../shaders/terrain';
import type { Uniforms } from '../shaders/uniforms';

const MARGIN = 100;
const REFLECTED_LAKE = 'Glaslyn';

export function buildLakes(t: Terrain, u: Uniforms, reflectionScale: number): Group {
  const { cols, east0, north0, cell } = t.meta;
  const group = new Group();
  for (const lake of t.meta.lakes) {
    let e0 = Infinity;
    let e1 = -Infinity;
    let n0 = Infinity;
    let n1 = -Infinity;
    t.mask.forEach((id, k) => {
      if (id !== lake.id) return;
      const e = east0 + (k % cols) * cell;
      const n = north0 + Math.floor(k / cols) * cell;
      e0 = Math.min(e0, e);
      e1 = Math.max(e1, e + cell);
      n0 = Math.min(n0, n);
      n1 = Math.max(n1, n + cell);
    });
    const a = gridToWorld(e0 - MARGIN, n0 - MARGIN);
    const b = gridToWorld(e1 + MARGIN, n1 + MARGIN);
    const cx = (a.x + b.x) / 2;
    const cz = (a.z + b.z) / 2;
    const geometry = new PlaneGeometry(b.x - a.x, a.z - b.z);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(cx, lake.level, cz);

    const material = new MeshBasicNodeMaterial();
    material.positionNode = terrainPosition(u); // same vertical exaggeration as the ground
    let reflection = null;
    if (lake.name === REFLECTED_LAKE && reflectionScale > 0) {
      reflection = reflector({ resolutionScale: reflectionScale, bounces: false });
      reflection.target.rotateX(-Math.PI / 2);
      reflection.target.position.set(cx, lake.level, cz);
      group.add(reflection.target);
    }
    material.colorNode = lakeColor(u, reflection);
    const mesh = new Mesh(geometry, material);
    mesh.name = lake.name;
    group.add(mesh);
  }
  return group;
}
