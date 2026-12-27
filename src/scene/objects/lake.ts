/**
 * Lakes: one flat plane per lake at its water level, covering the lake's box plus a margin. The
 * ground picture is drawn over them and is clear exactly where there is water, so the shoreline is
 * the surveyed one (scripts/data/ground.py).
 */
import { Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { gridToWorld, LAKES } from '../data/terrain';
import { lakeColor } from '../shaders/lake';
import type { Uniforms } from '../shaders/uniforms';

const MARGIN = 100;

export function buildLakes(u: Uniforms): Group {
  const group = new Group();
  // One material for both: the water is the slowest shader to compile, about a second on a small laptop.
  const material = new MeshBasicNodeMaterial();
  material.colorNode = lakeColor(u);
  for (const lake of LAKES) {
    const a = gridToWorld(lake.east0 - MARGIN, lake.north0 - MARGIN);
    const b = gridToWorld(lake.east1 + MARGIN, lake.north1 + MARGIN);
    const geometry = new PlaneGeometry(b.x - a.x, a.z - b.z);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate((a.x + b.x) / 2, lake.level, (a.z + b.z) / 2);
    const mesh = new Mesh(geometry, material);
    mesh.name = lake.name;
    group.add(mesh);
  }
  return group;
}
