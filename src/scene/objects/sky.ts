/** The sky dome: a large sphere, seen from inside, that is moved to the camera every frame. */
import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { skyColor } from '../shaders/sky';
import type { Uniforms } from '../shaders/uniforms';

export const SKY_RADIUS = 60000;

export function buildSky(u: Uniforms, auroraRibbons: number): Mesh {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  material.colorNode = skyColor(u, undefined, auroraRibbons);
  const mesh = new Mesh(new SphereGeometry(SKY_RADIUS, 64, 32), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
