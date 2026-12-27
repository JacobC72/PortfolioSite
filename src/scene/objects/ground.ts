/**
 * The ground pictures on pieces of a large sphere round the camera (shaders/ground.ts): the main one,
 * and the ridge to its right, which only shows while the camera is turned to a star.
 */
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { smoothstep, uv } from 'three/tsl';
import { GROUND_VIEW, groundColor, SIDE_VIEW, type PictureView } from '../shaders/ground';
import type { Uniforms } from '../shaders/uniforms';

/**
 * How far off each part is drawn, metres: nearer than the lakes, so the solid ground hides (and saves
 * drawing) everything behind it. Each picture is drawn twice: its solid part first, then its soft edges,
 * which blend over the finished sky and water and skip what is already solid.
 */
const DISTANCE = { solid: 50, edges: 51, sideSolid: 52, sideEdges: 53 } as const;
/** This opaque counts as solid. */
const SOLID = 0.97;
/** Degrees between vertices, about. */
const STEP = 1;

function piece({ bearing0, bearing1, top, bottom }: PictureView, radius: number): BufferGeometry {
  const cols = Math.ceil((bearing1 - bearing0) / STEP);
  const rows = Math.ceil((top - bottom) / STEP);
  const positions = new Float32Array((cols + 1) * (rows + 1) * 3);
  const uvs = new Float32Array((cols + 1) * (rows + 1) * 2);
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const e = ((bottom + (top - bottom) * v) * Math.PI) / 180;
    for (let i = 0; i <= cols; i++) {
      const h = i / cols;
      const b = ((bearing0 + (bearing1 - bearing0) * h) * Math.PI) / 180;
      const k = j * (cols + 1) + i;
      positions.set([Math.sin(b) * Math.cos(e) * radius, Math.sin(e) * radius, -Math.cos(b) * Math.cos(e) * radius], k * 3);
      uvs.set([h, v], k * 2);
      if (i < cols && j < rows) index.push(k, k + 1, k + cols + 2, k, k + cols + 2, k + cols + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}

export function buildGround(u: Uniforms): Group {
  const group = new Group();
  group.name = 'ground';
  const add = (view: PictureView, colour: Node<'vec4'>, cover: Node<'float'>, solid: number, edges: number, order: number) => {
    for (const isSolid of [true, false]) {
      const material = new MeshBasicNodeMaterial({ transparent: !isSolid, depthWrite: isSolid });
      material.colorNode = colour.rgb;
      material.opacityNode = isSolid ? null : cover;
      if (isSolid) material.maskNode = cover.greaterThan(SOLID);
      const mesh = new Mesh(piece(view, isSolid ? solid : edges), material);
      mesh.renderOrder = isSolid ? order - 10 : order; // the solid parts come before the sky dome (-1)
      mesh.frustumCulled = view === SIDE_VIEW; // costs nothing until it is in view
      group.add(mesh);
    }
  };
  const ridge = groundColor(u, uv(), u.sideMap, u.sideKeyMap);
  add(SIDE_VIEW, ridge, ridge.a, DISTANCE.sideSolid, DISTANCE.sideEdges, 4);
  // The last degree or so fades into the side piece behind it, so no join shows.
  const main = groundColor(u, uv());
  add(GROUND_VIEW, main, main.a.mul(smoothstep(1, 0.988, uv().x)), DISTANCE.solid, DISTANCE.edges, 5);
  return group;
}
