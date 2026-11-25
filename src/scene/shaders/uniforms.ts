/**
 * Every shader uniform in the scene, created once from the look and updated in place by
 * applyLook() (the tuning panel calls it on every change, so nothing is recompiled).
 * Colours are vec3 uniforms holding linear RGB, converted from the look's sRGB hex strings.
 */
import { Color, LinearFilter, Matrix3, RepeatWrapping, SRGBColorSpace, Texture, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { eqjToWorld, worldToGal, type Mat3 } from '../astro/coords';
import type { Look } from '../look';

function setMatrix(u: { value: Matrix3 }, m: Mat3) {
  u.value.set(m[0][0], m[0][1], m[0][2], m[1][0], m[1][1], m[1][2], m[2][0], m[2][1], m[2][2]);
}

const scratch = new Color();
const colorUniform = () => uniform(new Vector3());
function setColor(u: ReturnType<typeof colorUniform>, hex: string) {
  scratch.set(hex); // sRGB hex → linear working space
  u.value.set(scratch.r, scratch.g, scratch.b);
}

export function createUniforms(look: Look) {
  const u = {
    /** Animation time in seconds. Frozen in deterministic mode and with reduced motion. */
    time: uniform(0),
    exaggeration: uniform(1),
    /** Height the exaggeration scales about (Llyn Llydaw's level), metres. */
    exaggerationBase: uniform(428.8),
    terrainNear: colorUniform(),
    terrainHaze: colorUniform(),
    hazeDensity: uniform(0),
    layering: uniform(0),
    skylight: uniform(0),
    key: uniform(0),
    keyColour: colorUniform(),
    /** Unit world direction towards the key light. */
    keyDirection: uniform(new Vector3(0, 1, 0)),
    lakeBrightness: uniform(1),
    skyZenith: colorUniform(),
    skyHorizon: colorUniform(),
    glowHeight: uniform(0),
    lakeReflectivity: uniform(1),
    /** World direction → galactic direction (rotates the Milky Way with sky time). */
    worldToGal: uniform(new Matrix3()),
    /** J2000 equatorial direction → world direction (rotates the stars). */
    eqjToWorld: uniform(new Matrix3()),
    mwExposure: uniform(1),
    mwLift: uniform(0),
    mwSaturation: uniform(1),
    mwTint: colorUniform(),
    mwGlow: colorUniform(),
    mwCore: colorUniform(),
    mwCoreLevel: uniform(1),
    mwColourise: uniform(0),
    starBrightness: uniform(1),
    /** 1 on the ground, rising to look.lookUp.starBoost in the sky (set each frame). */
    starBoost: uniform(1),
    starSize: uniform(2),
    twinkle: uniform(0),
    starColour: uniform(1),
    kp: uniform(0),
    /** Bearing of the aurora's centre and its width, radians (set per composition each frame). */
    auroraAzimuth: uniform(0),
    auroraWidth: uniform(1),
    auroraBrightness: uniform(0),
    /** Elevation of the curtains' lower edge, radians. */
    auroraBase: uniform(0),
    lakeBoost: uniform(1),
    ripple: uniform(0),
    sheen: uniform(0),
    /** World height of the mist layer, metres. */
    mistLevel: uniform(0),
    mistThickness: uniform(1),
    mistDensity: uniform(0),
    mistColour: colorUniform(),
    signExposure: uniform(1),
    signDesaturate: uniform(0),
    signGlow: uniform(0),
    signGlowColour: colorUniform(),
    vignette: uniform(0),
    grain: uniform(0),
    exposure: uniform(1),
    bloom: uniform(0),
    /** The Gaia Milky Way, equirectangular in galactic coordinates. Its image arrives later (loadMilkyWay). */
    milkyWayMap: milkyWayTexture(),
  };
  applyLook(u, look);
  return u;
}

function milkyWayTexture(): Texture {
  const t = new Texture();
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping; // longitude wraps
  // The texture is magnified at every field of view the scene uses, so no mipmaps: they would
  // also draw a seam where longitude wraps from 1 back to 0.
  t.generateMipmaps = false;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  return t;
}

/** Points the sky at a moment (stars and Milky Way together). */
export function setSkyTime(u: Uniforms, date: Date): void {
  setMatrix(u.worldToGal, worldToGal(date));
  setMatrix(u.eqjToWorld, eqjToWorld(date));
}

export type Uniforms = ReturnType<typeof createUniforms>;

export function applyLook(u: Uniforms, look: Look): void {
  u.exaggeration.value = look.terrain.exaggeration;
  setColor(u.terrainNear, look.terrain.near);
  setColor(u.terrainHaze, look.terrain.haze);
  u.hazeDensity.value = look.terrain.hazeDensity;
  u.layering.value = look.terrain.layering;
  u.skylight.value = look.terrain.skylight;
  u.key.value = look.terrain.key;
  setColor(u.keyColour, look.terrain.keyColour);
  {
    // World frame: x east, y up, z south. Bearing clockwise from north.
    const az = (look.terrain.keyAzimuth * Math.PI) / 180;
    const el = (look.terrain.keyElevation * Math.PI) / 180;
    u.keyDirection.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  }
  u.lakeBrightness.value = look.lake.brightness;
  setColor(u.skyZenith, look.sky.zenith);
  setColor(u.skyHorizon, look.sky.horizon);
  u.glowHeight.value = (look.sky.glowHeight * Math.PI) / 180;
  u.lakeReflectivity.value = look.lake.reflectivity;
  u.mwExposure.value = look.milkyWay.exposure;
  u.mwLift.value = look.milkyWay.lift;
  u.mwSaturation.value = look.milkyWay.saturation;
  setColor(u.mwTint, look.milkyWay.tint);
  setColor(u.mwGlow, look.milkyWay.glow);
  setColor(u.mwCore, look.milkyWay.core);
  u.mwCoreLevel.value = look.milkyWay.coreLevel;
  u.mwColourise.value = look.milkyWay.colourise;
  u.starBrightness.value = look.stars.brightness;
  u.starSize.value = look.stars.size;
  u.twinkle.value = look.stars.twinkle;
  u.starColour.value = look.stars.colour;
  u.kp.value = look.kp;
  u.auroraBrightness.value = look.aurora.brightness;
  u.lakeBoost.value = look.lake.boost;
  u.ripple.value = look.lake.ripple;
  u.sheen.value = look.lake.sheen;
  u.mistLevel.value = GLASLYN_LEVEL + look.mist.level;
  u.mistThickness.value = look.mist.thickness;
  u.mistDensity.value = look.mist.density;
  setColor(u.mistColour, look.mist.colour);
  u.signExposure.value = look.signpost.exposure;
  u.signDesaturate.value = look.signpost.desaturate;
  u.signGlow.value = look.signpost.glow;
  setColor(u.signGlowColour, look.signpost.glowColour);
  u.vignette.value = look.post.vignette;
  u.grain.value = look.post.grain;
  u.exposure.value = look.post.exposure;
  u.bloom.value = look.post.bloom;
}

/** Glaslyn's water level in terrain.json, metres (the mist pools above it). */
const GLASLYN_LEVEL = 599.6;
