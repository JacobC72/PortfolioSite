/**
 * Aurora (SKY-4), added to the sky colour. A few curtains, one behind another: each curtain's
 * lower edge wanders in elevation along the azimuth (low-frequency noise), fine vertical rays
 * come from high-frequency noise along the azimuth only, and the colour runs from oxygen green
 * (557.7 nm) at the base to magenta-red (630 nm) at the top. Kp sets brightness and
 * how high the curtains reach, through auroraFor (src/scene/aurora.ts). Placement (azimuth, width)
 * is artistic, per composition.
 *
 * The noise only runs inside the aurora's window (an If branch): the rest of the sky skips it.
 */
import { abs, asin, atan, exp, float, Fn, If, max, mix, mod, mx_noise_float, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Uniforms } from './uniforms';

const GREEN = vec3(0.2, 0.85, 0.45);
const TOP = vec3(0.42, 0.16, 0.36);

export function aurora(u: Uniforms, direction: Node<'vec3'>, ribbons: number) {
  return Fn(() => {
    const result = vec3(0).toVar();
    const bearing = atan(direction.x, direction.z.negate());
    const elevation = asin(direction.y.clamp(-1, 1));
    // Azimuth relative to the aurora's centre, wrapped to −π…π.
    const rel = mod(bearing.sub(u.auroraAzimuth).add(Math.PI), 2 * Math.PI).sub(Math.PI).toVar();
    const side = smoothstep(u.auroraWidth.mul(0.5), u.auroraWidth.mul(0.2), abs(rel));
    // Kp's level comes from auroraFor (src/scene/aurora.ts).
    const gain = u.auroraGain.mul(u.auroraBrightness);
    const inside = side.mul(gain).greaterThan(0).and(elevation.greaterThan(u.auroraBase.sub(0.06)));

    If(inside, () => {
      const reach = u.auroraReach;
      const drift = u.time.mul(0.02);
      let sum: Node<'vec3'> = vec3(0);
      for (let i = 0; i < ribbons; i++) {
        const base = u.auroraBase.add(0.018 * i).add(mx_noise_float(vec2(rel.mul(2.2).add(i * 7.3), drift.add(i * 3.1))).mul(0.03));
        const above = elevation.sub(base);
        const height = reach.mul(0.55 + 0.25 * i);
        const vertical = smoothstep(-0.006, 0.008, above).mul(exp(max(above, 0).div(height).negate()));
        const rays = float(0.45).add(mx_noise_float(vec2(rel.mul(70 + 25 * i).add(i * 13), u.time.mul(0.12))).mul(0.55).max(0));
        const colour = mix(GREEN, TOP, smoothstep(0, height.mul(1.2), above));
        sum = sum.add(colour.mul(vertical).mul(rays).mul(1 - 0.25 * i));
      }
      result.assign(sum.mul(side).mul(gain));
    });
    return result;
  })();
}
