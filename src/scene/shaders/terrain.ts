/**
 * Terrain shading (LS-2): dark ground fading into haze with distance, optionally stepped
 * into silhouette layers, with a faint skylight on slopes that face the sky.
 */
import { cameraPosition, dot, exp, float, floor, max, mix, normalWorld, positionLocal, positionWorld, vec3 } from 'three/tsl';
import { withMist } from './mist';
import { moonLight } from './moon';
import type { Uniforms } from './uniforms';

/** Vertical exaggeration about the lake level, applied in the vertex shader. */
export function terrainPosition(u: Uniforms) {
  const y = positionLocal.y.sub(u.exaggerationBase).mul(u.exaggeration).add(u.exaggerationBase);
  return vec3(positionLocal.x, y, positionLocal.z);
}

export function terrainColor(u: Uniforms) {
  const distKm = positionWorld.sub(cameraPosition).length().div(1000);
  const haze = float(1).sub(exp(distKm.mul(u.hazeDensity).negate()));
  // Step the haze into five layers, blended in by `layering`.
  const stepped = floor(haze.mul(5).add(0.5)).div(5);
  const h = mix(haze, stepped, u.layering);
  // Faint light from the sky on upward-facing slopes, tinted by the horizon glow.
  const sky = u.skyHorizon.mul(max(normalWorld.y, 0).pow(2)).mul(u.skylight);
  // A soft key light, so slopes facing it separate from those facing away. It fades with
  // distance along with the haze, so far ridges stay flat silhouettes against the sky.
  // Moonlight (SKY-3) strengthens it: the slopes read more on a bright night.
  const key = u.keyColour.mul(max(dot(normalWorld, u.keyDirection), 0)).mul(u.key).mul(float(1).add(moonLight(u).mul(u.moonKey)));
  return withMist(u, mix(u.terrainNear.add(sky).add(key), u.terrainHaze, h), true);
}
