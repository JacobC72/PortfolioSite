/**
 * Lake surface (LS-4): dark, nearly still water under the mist. It mirrors the sky and the ground
 * picture, at every quality tier and without drawing the scene twice.
 */
import { cameraPosition, dot, float, max, mix, mx_noise_vec3, positionWorld, pow, smoothstep, vec3 } from 'three/tsl';
import { groundColor, groundUv } from './ground';
import { withMist } from './mist';
import { skyColor } from './sky';
import type { Uniforms } from './uniforms';

/** About how far the cwm's walls stand from the water, metres: where a mirrored ray meets the picture. */
const WALLS = 650;

/** Two octaves of drifting noise: how far the ripples tip the surface. */
function rippleOffset(u: Uniforms) {
  const p = positionWorld.xz;
  const a = mx_noise_vec3(vec3(p.mul(0.06), u.time.mul(0.35))).xy;
  const b = mx_noise_vec3(vec3(p.mul(0.19), u.time.mul(0.6))).xy.mul(0.5);
  return a.add(b).mul(u.ripple);
}

export function lakeColor(u: Uniforms) {
  const view = positionWorld.sub(cameraPosition).normalize();
  // Schlick Fresnel for water (F0 ≈ 0.02): grazing views reflect almost everything.
  const cosTheta = max(view.y.negate(), 0);
  const fresnel = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosTheta), 5)));
  const ripple = rippleOffset(u);
  const r = vec3(view.x.add(ripple.x.mul(20)), view.y.negate(), view.z.add(ripple.y.mul(20))).normalize();
  // Still water dulls what it mirrors: the Milky Way straight overhead would otherwise glare on a phone.
  const bright = skyColor(u, r, 0);
  const sky = bright.div(dot(bright, vec3(0.2126, 0.7152, 0.0722)).mul(5).add(1));
  // The picture was drawn from the camera, so look up the point the ray reaches as seen from there.
  const wall = groundColor(u, groundUv(positionWorld.add(r.mul(WALLS)).sub(u.eye).normalize()));
  const cover = wall.a.mul(smoothstep(0.62, 0.4, r.y));
  const mirrored = mix(sky, wall.rgb, cover.mul(float(1).sub(u.sheen)));
  const amount = fresnel.mul(u.lakeBoost).clamp(0, 1).mul(u.lakeReflectivity);
  return withMist(u, mix(u.lakeDepth, mirrored.mul(u.lakeBrightness), amount));
}
