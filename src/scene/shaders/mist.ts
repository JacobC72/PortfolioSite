/**
 * Mist (LS-4): height fog that pools just above Glaslyn and thins out going up, broken up by
 * slowly drifting noise. It's applied per fragment in the terrain and lake shaders rather than
 * drawn as planes, so there are no hard lines where ground meets mist, and it works the same on
 * WebGPU and WebGL without a depth texture.
 */
import { cameraPosition, exp, float, max, mix, mx_fractal_noise_float, positionWorld, varying, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Uniforms } from './uniforms';

/**
 * `perVertex`: compute the noise in the vertex shader. The noise varies over ~400 m and terrain
 * vertices are 50 m apart, so this looks the same and saves three octaves of noise per pixel.
 */
export function withMist(u: Uniforms, colour: Node<'vec3'>, perVertex = false) {
  const p = positionWorld;
  const layer = exp(max(p.y.sub(u.mistLevel), 0).div(u.mistThickness).negate());
  const drift = u.time.mul(0.6);
  const raw = mx_fractal_noise_float(vec3(p.x.add(drift).mul(0.0025), p.z.mul(0.0025), u.time.mul(0.004)), 3, 2, 0.5)
    .mul(0.6)
    .add(0.55)
    .clamp(0, 1);
  const noise = perVertex ? varying(raw) : raw;
  const distKm = p.sub(cameraPosition).length().div(1000);
  const amount = float(1).sub(exp(distKm.mul(u.mistDensity).mul(layer).mul(noise).negate()));
  return mix(colour, u.mistColour, amount);
}
