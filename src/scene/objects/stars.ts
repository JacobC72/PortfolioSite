/** The star field: catalogue stars plus seeded faint ones, as one instanced mesh of quads. */
import {
  AdditiveBlending,
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
} from 'three/webgpu';
import { apply, eqjToWorld } from '../astro/coords';
import { faintStars, starColour, type Star } from '../data/stars';
import { streamFor } from '../random';
import { starNodes } from '../shaders/stars';
import type { Uniforms } from '../shaders/uniforms';

export function buildStars(catalogue: Star[], extra: number, seed: number, u: Uniforms, date: Date): Mesh {
  // Only the stars that are up: the sky is one fixed night, and half of them are below the horizon.
  const toWorld = eqjToWorld(date);
  const stars = catalogue.concat(faintStars(extra, seed)).filter((s) => apply(toWorld, s.dir)[1] > -0.02);
  const n = stars.length;
  const dir = new Float32Array(n * 3);
  const mag = new Float32Array(n);
  const colour = new Float32Array(n * 3);
  const phase = new Float32Array(n);
  const rand = streamFor(seed, 'twinkle');
  stars.forEach((s, i) => {
    dir.set(s.dir, i * 3);
    mag[i] = s.mag;
    colour.set(starColour(s.bv), i * 3);
    phase[i] = rand();
  });

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('starDir', new InstancedBufferAttribute(dir, 3));
  geometry.setAttribute('starMag', new InstancedBufferAttribute(mag, 1));
  geometry.setAttribute('starColour', new InstancedBufferAttribute(colour, 3));
  geometry.setAttribute('starPhase', new InstancedBufferAttribute(phase, 1));
  geometry.instanceCount = n;

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  const nodes = starNodes(u);
  material.vertexNode = nodes.vertexNode;
  material.colorNode = nodes.colorNode;

  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'stars';
  return mesh;
}
