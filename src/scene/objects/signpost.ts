/**
 * The signpost card (LS-6): the cut-out image on a plane in the foreground, drawn last and over
 * everything (nothing in the scene is nearer). It goes through the same post chain as the rest
 * of the scene (exposure, bloom on the lantern, vignette, tone mapping, grain), which is what
 * makes it sit in the photograph rather than on top of it. Scene.tsx places it every frame.
 */
import {
  CustomBlending,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
} from 'three/webgpu';
import { float, luminance, mix, smoothstep, texture, uv, vec2, vec4 } from 'three/tsl';
import { LANTERN, SIGNPOST_IMAGE } from '../signpost';

/** The flame in texture coordinates (v runs up). */
const LANTERN_UV = vec2(LANTERN.x / SIGNPOST_IMAGE.width, 1 - LANTERN.y / SIGNPOST_IMAGE.height);
/** Reach of the glow, as a fraction of the image's height. */
const GLOW_RADIUS = 0.115;
import type { Uniforms } from '../shaders/uniforms';

export function buildSignpost(u: Uniforms): { mesh: Mesh; map: Texture } {
  const map = new Texture();
  map.colorSpace = SRGBColorSpace;
  // The image is sharp enough for a phone's dense screen; mipmaps keep its grain from shimmering on others.
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;

  const texel = texture(map);
  // Darkened to sit in the night, except the light itself: the flame and the lit glass keep
  // their brightness (a light source is not dimmed by the exposure that darkens what it lights).
  const lum = luminance(texel.rgb);
  const exposure = mix(u.signExposure, float(1), smoothstep(0.45, 0.85, lum));
  const rgb = mix(texel.rgb, lum, u.signDesaturate.mul(float(1).sub(smoothstep(0.45, 0.85, lum)))).mul(exposure);
  // The lantern's light in the air around it: a soft warm falloff around the flame, added over
  // whatever is behind (premultiplied alpha: the card's own pixels cover, the glow only adds).
  // It must reach zero inside the card, or its edge would show: the card ends 144 px right of the
  // flame, 0.12 of the image's height.
  const toFlame = uv().sub(LANTERN_UV).mul(vec2(SIGNPOST_IMAGE.width / SIGNPOST_IMAGE.height, 1));
  const falloff = float(1).sub(toFlame.length().div(GLOW_RADIUS)).max(0).pow(2.5);
  // Only in the air: over the lantern and the wood the image already has its own light.
  const glow = u.signGlowColour.mul(falloff.mul(u.signGlow).mul(float(1).sub(texel.a)));
  // Premultiplied blending, set explicitly: source + destination × (1 − alpha).
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });
  material.colorNode = vec4(rgb.mul(texel.a).add(glow), texel.a);
  // Not visible until the image has arrived (an empty texture would draw as a black card).
  material.visible = false;

  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.name = 'signpost';
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  return { mesh, map };
}

/** Loads the cut-out into the card's texture and shows the card. */
export async function loadSignpost(card: { mesh: Mesh; map: Texture }): Promise<void> {
  const blob = await fetch(SIGNPOST_IMAGE.src).then((r) => r.blob());
  card.map.image = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
  card.map.flipY = false; // flipped on decode, as for the Milky Way
  card.map.needsUpdate = true;
  (card.mesh.material as MeshBasicNodeMaterial).visible = true;
}
