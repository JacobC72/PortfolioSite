/**
 * The ground (LS-2): a picture of the real place drawn once from the fixed camera
 * (scripts/data/ground.py), placed on the directions it was drawn for. The night's own light is in
 * the picture; the moon's (SKY-3) is a second one, added live with tonight's phase.
 */
import { asin, atan, dot, float, mix, texture, vec2, vec3, vec4 } from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import { moonLight } from './moon';
import type { Uniforms } from './uniforms';

export interface PictureView {
  bearing0: number;
  bearing1: number;
  top: number;
  bottom: number;
}

/** The parts of the view the two pictures cover, degrees: the same numbers as VIEWS in ground.py. */
export const GROUND_VIEW: PictureView = { bearing0: 156, bearing1: 300, top: 24, bottom: -30 };
/** The ridge to the right of it: in view only while the camera is turned to a star (SN-3). */
export const SIDE_VIEW: PictureView = { bearing0: 297, bearing1: 345, top: 34, bottom: -24 };

const DEG = Math.PI / 180;
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Where a unit world direction falls on the picture (v runs up). */
export function groundUv(direction: Node<'vec3'>) {
  const { bearing0, bearing1, top, bottom } = GROUND_VIEW;
  // Bearings measured from the middle of the picture, so the angle never wraps inside it.
  const middle = ((bearing0 + bearing1) / 2) * DEG;
  const [s, c] = [Math.sin(middle), Math.cos(middle)];
  const ahead = direction.x.mul(s).sub(direction.z.mul(c));
  const right = direction.x.mul(c).add(direction.z.mul(s));
  const x = atan(right, ahead).div((bearing1 - bearing0) * DEG).add(0.5);
  const y = asin(direction.y.clamp(-1, 1)).sub(bottom * DEG).div((top - bottom) * DEG);
  return vec2(x, y);
}

/** The ground's colour now, with its cover in alpha (0 where there is sky or water). */
export function groundColor(u: Uniforms, at: Node<'vec2'>, map: Texture = u.groundMap, keyMap: Texture = u.groundKeyMap) {
  const picture = texture(map, at);
  const grey = dot(picture.rgb, LUMA);
  const colour = mix(vec3(grey), picture.rgb, u.groundSaturation);
  const night = colour.mul(u.groundTint).mul(u.groundExposure);
  // The second picture says how much more the moon lights each point, so the first one's detail stays.
  const moon = colour.mul(u.moonColour).mul(texture(keyMap, at).r).mul(moonLight(u)).mul(u.groundMoon);
  return vec4(night.add(moon), float(picture.a));
}
