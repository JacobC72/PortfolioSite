/**
 * Lake surface (LS-4): a Fresnel mirror with a gentle ripple, under the mist.
 * With a planar reflection (high and medium tiers) the mountains and stars appear in the water;
 * without one (low tier) it reflects the sky only.
 */
import { cameraPosition, float, max, mix, mx_noise_vec3, positionWorld, pow, vec3 } from 'three/tsl';
import type { ReflectorNode } from 'three/webgpu';
import { withMist } from './mist';
import { skyColor } from './sky';
import type { Uniforms } from './uniforms';

/** Two octaves of drifting noise: a small 2D offset for the reflection. */
function rippleOffset(u: Uniforms) {
  const p = positionWorld.xz;
  const a = mx_noise_vec3(vec3(p.mul(0.06), u.time.mul(0.35))).xy;
  const b = mx_noise_vec3(vec3(p.mul(0.19), u.time.mul(0.6))).xy.mul(0.5);
  return a.add(b).mul(u.ripple);
}

export function lakeColor(u: Uniforms, reflection: ReflectorNode | null) {
  const view = positionWorld.sub(cameraPosition).normalize();
  // Schlick Fresnel for water (F0 ≈ 0.02): grazing views reflect almost everything.
  const cosTheta = max(view.y.negate(), 0);
  const fresnel = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosTheta), 5)));
  const ripple = rippleOffset(u);
  const r = vec3(view.x.add(ripple.x.mul(20)), view.y.negate(), view.z.add(ripple.y.mul(20))).normalize();
  const skyOnly = skyColor(u, r, 0);
  let mirrored;
  if (reflection) {
    reflection.uvNode = reflection.uvNode?.add(ripple) ?? null;
    mirrored = mix(reflection.rgb, skyOnly, u.sheen);
  } else {
    mirrored = skyOnly;
  }
  const amount = fresnel.mul(u.lakeBoost).clamp(0, 1).mul(u.lakeReflectivity);
  return withMist(u, mix(u.terrainNear, mirrored.mul(u.lakeBrightness), amount));
}
