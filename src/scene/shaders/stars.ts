/**
 * Stars (SKY-1): one camera-facing quad per star, drawn additively. WebGPU has no large point
 * sizes, so the vertex shader places each quad's corners in clip space around the star's
 * direction. Size is a fraction of the screen height, so stars look the same at any pixel ratio.
 */
import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  dot,
  exp,
  exp2,
  float,
  mix,
  positionGeometry,
  screenSize,
  sin,
  smoothstep,
  vec2,
  vec3,
  vec4,
  varying,
} from 'three/tsl';
import { moonLight } from './moon';
import { starlight } from './sky';
import type { Uniforms } from './uniforms';

/** Distance at which stars are drawn: inside the sky dome, beyond all terrain. */
const STAR_DISTANCE = 50000;

export function starNodes(u: Uniforms) {
  const dirEqj = attribute<'vec3'>('starDir', 'vec3');
  const mag = attribute<'float'>('starMag', 'float');
  const colour = attribute<'vec3'>('starColour', 'vec3');
  const phase = attribute<'float'>('starPhase', 'float');
  const corner = positionGeometry.xy; // −1…1

  const world = u.eqjToWorld.mul(dirEqj).normalize();
  const view = cameraViewMatrix.mul(vec4(world.mul(STAR_DISTANCE), 0)).xyz;
  const clip = cameraProjectionMatrix.mul(vec4(view, 1));
  // Brighter stars are a little larger (a photograph's bloom); faint ones keep a minimum size.
  const grow = clamp(float(4).sub(mag).div(5), 0, 1.2);
  const halfSize = u.starSize.mul(0.001).mul(float(1).add(grow.mul(1.6)));
  const offset = vec2(corner.x.mul(screenSize.y).div(screenSize.x), corner.y).mul(halfSize).mul(clip.w);
  const vertexNode = vec4(clip.xy.add(offset), clip.zw);

  // Brightness from magnitude, softened (true flux would make faint stars vanish): a star
  // 1 magnitude fainter is ~1.5× dimmer instead of 2.5×. Steep enough that, as in a photo, a few
  // stars stand out and most are only just there.
  const flux = clamp(exp2(mag.sub(1.5).mul(-0.6)), 0, 2.5);
  // The faint stars thin out behind the Milky Way's dust, so its dark lanes stay dark.
  const dust = mix(float(1), mix(float(0.25), float(1), starlight(u, world)), smoothstep(5, 7, mag));
  // Twinkle: stronger low in the sky (more air), seeded per star, frozen with animation time.
  const elevation = world.y;
  const scint = u.twinkle.mul(mix(float(1), float(0.25), clamp(elevation, 0, 1)));
  const twinkle = float(1).add(scint.mul(sin(u.time.mul(float(6).add(phase.mul(9))).add(phase.mul(40)))));
  const extinction = smoothstep(-0.01, 0.1, elevation).mul(mix(float(0.55), float(1), smoothstep(0, 0.35, elevation)));
  const tint = mix(vec3(1), colour, u.starColour);
  // Moonlight (SKY-3) washes out the faint stars; the bright ones hold.
  const moonWash = float(1).sub(moonLight(u).mul(u.moonDim).mul(smoothstep(1.5, 5, mag)));
  // Stars behind the moon's disc are hidden by it (the stars are drawn after the sky dome).
  const cosMoon = dot(world, u.moonDirection);
  const unhidden = smoothstep(u.moonSize.mul(1.1).cos(), u.moonSize.mul(0.9).cos(), cosMoon).mul(u.moonShown).oneMinus();

  const c = varying(corner);
  const r2 = dot(c, c);
  const disc = exp(r2.mul(-5)).mul(smoothstep(1, 0.6, r2));
  // starBoost rises as the view lifts to the sky: the eyes adjusting to the dark.
  const brightness = varying(flux.mul(dust).mul(twinkle).mul(extinction).mul(moonWash).mul(unhidden).mul(u.starBrightness).mul(u.starBoost));
  const colorNode = varying(tint).mul(brightness).mul(disc);

  return { vertexNode, colorNode };
}
