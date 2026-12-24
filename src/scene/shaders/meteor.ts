/**
 * The shooting star in the sky dome (SKY-6): a thin streak along the great circle between its
 * path's ends, brightest at the head with a fading trail behind it. Drawn in the dome like the
 * moon, so it costs no extra draw call and the lake reflects it. Nothing when meteorGain is 0.
 */
import { acos, atan, cross, dot, exp, float, normalize, smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Uniforms } from './uniforms';

/** The shooting star's light seen along a unit world direction. */
export function meteorColor(u: Uniforms, direction: Node<'vec3'>) {
  const a = u.meteorStart;
  const b = u.meteorEnd;
  // The path's plane, and a frame in it: angles along the path are measured from its start.
  const n = normalize(cross(a, b));
  const side = cross(n, a);
  const total = acos(dot(a, b).clamp(-1, 1));
  const along = atan(dot(direction, side), dot(direction, a));
  const off = dot(direction, n).abs();
  const w = u.meteorWidth;
  // Behind the head: the trail, fading to nothing over the tail's length; a soft edge in front.
  const behind = u.meteorHead.mul(total).sub(along);
  const trail = float(1)
    .sub(behind.div(total.mul(u.meteorTail).max(1e-5)))
    .clamp(0, 1)
    .pow(1.5)
    .mul(smoothstep(w.mul(-1.5), float(0), behind))
    .mul(smoothstep(float(0), w, along));
  const core = exp(off.div(w).pow(2).negate());
  const horizon = smoothstep(-0.01, 0.01, direction.y);
  return u.meteorColour.mul(u.meteorBrightness.mul(u.meteorGain).mul(core).mul(trail).mul(horizon));
}
