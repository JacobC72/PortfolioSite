/**
 * The sky dome's colour: a gradient from the zenith to a glow at the horizon, plus the Gaia
 * Milky Way rotated to the sky time (SKY-1), the moon and its light (SKY-3) and the aurora (SKY-4).
 * The stars are their own object.
 */
import { asin, atan, cameraPosition, dot, exp, float, max, mix, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { aurora } from './aurora';
import { meteorColor } from './meteor';
import { moonColor, moonLight } from './moon';
import type { Uniforms } from './uniforms';

/** Unit view direction from the camera through this fragment of the dome. */
export const skyDirection = positionWorld.sub(cameraPosition).normalize();

const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** The graded Milky Way seen along a unit world direction. */
export function milkyWay(u: Uniforms, direction: Node<'vec3'>) {
  const g = u.worldToGal.mul(direction);
  const l = atan(g.y, g.x);
  const b = asin(g.z.clamp(-1, 1));
  const uv = vec2(float(0.5).sub(l.div(2 * Math.PI)), float(0.5).add(b.div(Math.PI)));
  const raw = texture(u.milkyWayMap, uv).rgb;
  const lifted = max(raw.sub(u.mwLift), 0).mul(u.mwExposure);
  const luma = dot(lifted, LUMA);
  const gaia = mix(vec3(luma), lifted, u.mwSaturation).mul(u.mwTint);
  // Astrophoto ramp: hue from the faint glow's colour to the core's, by brightness. Each colour
  // is divided by its own luma, so the ramp changes hue without changing brightness.
  const hue = mix(u.mwGlow.div(dot(u.mwGlow, LUMA)), u.mwCore.div(dot(u.mwCore, LUMA)), smoothstep(0, u.mwCoreLevel, luma));
  const graded = mix(gaia, hue.mul(luma), u.mwColourise);
  // Extinction: the band fades into the haze over the last few degrees above the horizon.
  return graded.mul(smoothstep(0, 0.12, direction.y));
}

/**
 * Sky colour seen along a unit direction (the dome uses the view direction; the lake's sky-only
 * reflection its mirror). `ribbons` is the number of aurora curtains (0 leaves the aurora out).
 */
export function skyColor(u: Uniforms, direction: Node<'vec3'> = skyDirection, ribbons = 3) {
  const elevation = max(direction.y, 0).asin();
  const glow = exp(elevation.div(u.glowHeight).negate());
  // Moonlight (SKY-3) brightens the sky a little and dims the Milky Way, up to the look's cap.
  const light = moonLight(u);
  const sky = mix(u.skyZenith, u.skyHorizon, glow).mul(float(1).add(light.mul(u.moonSky)));
  const band = milkyWay(u, direction).mul(float(1).sub(light.mul(u.moonDim)));
  const base = sky.add(band).add(moonColor(u, direction)).add(meteorColor(u, direction));
  return ribbons > 0 ? base.add(aurora(u, direction, ribbons)) : base;
}
