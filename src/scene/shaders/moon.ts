/**
 * The moon in the sky dome (SKY-3): a disc shaded as a sphere lit by the sun, so the terminator
 * faces the sun at any phase, with a faint earthshine on the dark side and a soft glow round it.
 * It stands at the look's composed spot with tonight's phase (composeMoon); drawn in the dome, so
 * the lake reflects it. Not drawn around new moon (moonShown).
 */
import { acos, cross, dot, exp, float, max, mix, normalize, smoothstep, sqrt, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Uniforms } from './uniforms';

/** The moonlight now, 0 to 1, scaled by the look's overall strength. */
export function moonLight(u: Uniforms) {
  return u.moonlight.mul(u.moonStrength);
}

/** The moon's disc and glow seen along a unit world direction. */
export function moonColor(u: Uniforms, direction: Node<'vec3'>) {
  const m = u.moonDirection;
  const cosAngle = dot(direction, m).clamp(-1, 1);
  const angle = acos(cosAngle);
  // A frame on the disc: right and up as seen from the ground (the moon never reaches the zenith here).
  const right = normalize(cross(m, vec3(0, 1, 0)));
  const up = cross(right, m);
  const offset = direction.sub(m.mul(cosAngle));
  const radius = u.moonSize.sin();
  const x = dot(offset, right).div(radius);
  const y = dot(offset, up).div(radius);
  const r2 = x.mul(x).add(y.mul(y));
  const z = sqrt(max(float(1).sub(r2), 0));
  // The sphere's surface normal at this point of the disc, and the sun on it.
  const normal = right.mul(x).add(up.mul(y)).sub(m.mul(z));
  const lit = smoothstep(-0.06, 0.06, dot(normal, u.sunDirection));
  const limb = mix(float(0.72), float(1), z);
  const inside = smoothstep(u.moonSize.mul(0.93), u.moonSize, angle).oneMinus();
  const disc = u.moonColour.mul(u.moonBrightness).mul(mix(u.moonEarthshine, float(1), lit)).mul(limb).mul(inside);
  const glow = u.moonColour.mul(u.moonHalo).mul(exp(angle.div(u.moonHaloWidth).negate())).mul(moonLight(u));
  // Nothing below the horizon (the dome continues under the mountains, and the lake mirrors it).
  return disc.add(glow).mul(smoothstep(-0.02, 0.005, m.y)).mul(u.moonShown);
}
