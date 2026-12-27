/**
 * The moon in the sky dome (SKY-3): NASA's photograph of its face on a disc shaded as a sphere lit by the sun, so the terminator
 * faces the sun at any phase, with a faint earthshine on the dark side and a soft glow round it.
 * It stands at the look's composed spot with tonight's phase (composeMoon); drawn in the dome, so
 * the lake reflects it. Not drawn around new moon (moonShown).
 */
import { acos, cameraProjectionMatrix, cross, dot, exp, float, Fn, If, log2, max, mix, normalize, screenSize, smoothstep, sqrt, texture, vec2, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Uniforms } from './uniforms';

/** Width of public/scene/moon.webp, which the disc fills. */
const FACE_PIXELS = 256;

/** The moonlight now, 0 to 1, scaled by the look's overall strength. */
export function moonLight(u: Uniforms) {
  return u.moonlight.mul(u.moonStrength);
}

/** The moon's disc and glow seen along a unit world direction. The disc's sums only run on the disc. */
export function moonColor(u: Uniforms, direction: Node<'vec3'>) {
  return Fn(() => {
    const m = u.moonDirection;
    const angle = acos(dot(direction, m).clamp(-1, 1)).toVar();
    const result = u.moonColour.mul(u.moonHalo).mul(exp(angle.div(u.moonHaloWidth).negate())).mul(moonLight(u)).toVar();
    If(angle.lessThan(u.moonSize), () => {
      result.addAssign(moonDisc(u, direction, angle));
    });
    // Nothing below the horizon (the dome continues under the mountains, and the lake mirrors it).
    return result.mul(smoothstep(-0.02, 0.005, m.y)).mul(u.moonShown);
  })();
}

function moonDisc(u: Uniforms, direction: Node<'vec3'>, angle: Node<'float'>) {
  const m = u.moonDirection;
  const cosAngle = dot(direction, m).clamp(-1, 1);
  // A frame on the disc, along the moon's own north, so its face is turned as it really is.
  const right = normalize(cross(m, u.moonNorth));
  const up = cross(right, m);
  const offset = direction.sub(m.mul(cosAngle));
  const radius = u.moonSize.sin();
  const x = dot(offset, right).div(radius);
  const y = dot(offset, up).div(radius);
  const r2 = x.mul(x).add(y.mul(y));
  const z = sqrt(max(float(1).sub(r2), 0));
  // The sphere's surface normal at this point of the disc, and the sun on it.
  const normal = right.mul(x).add(up.mul(y)).sub(m.mul(z));
  // The light falls off gently towards the shadow line, as on a real rough ball of dust.
  const lit = smoothstep(-0.03, 0.42, dot(normal, u.sunDirection));
  const limb = mix(float(0.86), float(1), z);
  // Inside a branch the GPU cannot pick the picture's detail level itself: the picture's pixels per screen pixel.
  const pixel = float(2).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(screenSize.y));
  const level = max(log2(pixel.mul(FACE_PIXELS).div(u.moonSize.mul(2))), 0);
  const face = texture(u.moonMap, vec2(x, y).mul(0.5).add(0.5)).level(level).r;
  const inside = smoothstep(u.moonSize.mul(0.93), u.moonSize, angle).oneMinus();
  return u.moonColour.mul(u.moonBrightness).mul(mix(u.moonEarthshine, float(1), lit)).mul(limb).mul(face).mul(inside);
}
