/**
 * Every shader uniform in the scene, created once from the look and updated in place by
 * applyLook() (the tuning panel calls it on every change, so nothing is recompiled).
 * Colours are vec3 uniforms holding linear RGB, converted from the look's sRGB hex strings.
 */
import { Color, LinearFilter, LinearMipmapLinearFilter, Matrix3, RepeatWrapping, SRGBColorSpace, Texture, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { eqjToWorld, worldToGal, type Mat3 } from '../astro/coords';
import { moonlight, moonShown, type MoonState } from '../astro/moon';
import { auroraFor } from '../aurora';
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
    lakeDepth: colorUniform(),
    lakeBrightness: uniform(1),
    groundExposure: uniform(1),
    groundTint: colorUniform(),
    groundSaturation: uniform(1),
    groundMoon: uniform(0),
    /** The ground picture, and how strongly the moon lights each point of it (loadGround). */
    groundMap: pictureTexture(),
    groundKeyMap: pictureTexture(),
    /** The same two for the ridge to the right, which only the fly-to swings into view. */
    sideMap: pictureTexture(),
    sideKeyMap: pictureTexture(),
    skyZenith: colorUniform(),
    skyHorizon: colorUniform(),
    glowHeight: uniform(0),
    lakeReflectivity: uniform(1),
    /** Where the ground picture was drawn from: the camera at rest. */
    eye: uniform(new Vector3()),
    /** World direction → galactic direction (rotates the Milky Way with sky time). */
    worldToGal: uniform(new Matrix3()),
    /** J2000 equatorial direction → world direction (rotates the stars). */
    eqjToWorld: uniform(new Matrix3()),
    mwExposure: uniform(1),
    mwLift: uniform(0),
    mwSaturation: uniform(1),
    mwTint: colorUniform(),
    mwContrast: uniform(0),
    starBrightness: uniform(1),
    /** 1 on the ground, rising to look.lookUp.starBoost in the sky (set each frame). */
    starBoost: uniform(1),
    starSize: uniform(2),
    twinkle: uniform(0),
    starColour: uniform(1),
    /** The aurora's level from Kp (auroraFor, set by setAurora): brightness 0–1, and reach in radians. */
    auroraGain: uniform(0),
    auroraReach: uniform(0.05),
    /** Bearing of the aurora's centre and its width, radians (set per composition each frame). */
    auroraAzimuth: uniform(0),
    auroraWidth: uniform(1),
    auroraBrightness: uniform(0),
    /** Elevation of the curtains' lower edge, radians. */
    auroraBase: uniform(0),
    /** Unit world directions to the moon and the sun (set by setMoon). */
    moonDirection: uniform(new Vector3(0, -1, 0)),
    sunDirection: uniform(new Vector3(0, -1, 0)),
    /** The moon's north, to turn its face, and the photograph of it (loadMoon). */
    moonNorth: uniform(new Vector3(0, 1, 0)),
    moonMap: pictureTexture(),
    /** How much the moon lights the night now, 0 to 1 (its lit fraction). */
    moonlight: uniform(0),
    /** 1 when the moon is drawn, 0 around new moon (moonShown). */
    moonShown: uniform(0),
    moonSize: uniform(0.01),
    moonBrightness: uniform(1),
    moonEarthshine: uniform(0),
    moonColour: colorUniform(),
    moonHalo: uniform(0),
    moonHaloWidth: uniform(0.1),
    moonStrength: uniform(1),
    moonDim: uniform(0),
    moonSky: uniform(0),
    moonKey: uniform(0),
    /** The shooting star in flight (SKY-6): unit world directions to its path's ends (never equal). */
    meteorStart: uniform(new Vector3(1, 0, 0)),
    meteorEnd: uniform(new Vector3(0, 0, -1)),
    /** How far along the path its head is, 0 to 1, and its brightness now (0 when none is flying). */
    meteorHead: uniform(0),
    meteorGain: uniform(0),
    /** Streak width, radians (set each frame from look.meteors.width in pixels). */
    meteorWidth: uniform(0.001),
    meteorTail: uniform(0.45),
    meteorBrightness: uniform(1),
    meteorColour: colorUniform(),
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

function pictureTexture(): Texture {
  const t = new Texture();
  t.colorSpace = SRGBColorSpace;
  // Finer than most screens, so mipmaps keep it from shimmering as the view tilts.
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  return t;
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

/**
 * Places the moon (SKY-3): its direction, the sun's (which shades it), and its light. `m` is the
 * moon as placed for the frame (composeMoon); `arrive` (0 to 1) fades it and its light in after the load.
 */
export function setMoon(u: Uniforms, m: MoonState, arrive = 1): void {
  u.moonDirection.value.set(...m.direction);
  u.sunDirection.value.set(...m.sun);
  u.moonNorth.value.set(...m.north);
  u.moonShown.value = moonShown(m.illuminated) * arrive;
  u.moonlight.value = moonlight(m) * u.moonShown.value;
}

export type Uniforms = ReturnType<typeof createUniforms>;

export function applyLook(u: Uniforms, look: Look): void {
  setColor(u.lakeDepth, look.lake.depth);
  u.lakeBrightness.value = look.lake.brightness;
  u.groundExposure.value = look.ground.exposure;
  setColor(u.groundTint, look.ground.tint);
  u.groundSaturation.value = look.ground.saturation;
  u.groundMoon.value = look.ground.moon;
  setColor(u.skyZenith, look.sky.zenith);
  setColor(u.skyHorizon, look.sky.horizon);
  u.glowHeight.value = (look.sky.glowHeight * Math.PI) / 180;
  u.lakeReflectivity.value = look.lake.reflectivity;
  u.mwExposure.value = look.milkyWay.exposure;
  u.mwLift.value = look.milkyWay.lift;
  u.mwSaturation.value = look.milkyWay.saturation;
  setColor(u.mwTint, look.milkyWay.tint);
  u.mwContrast.value = look.milkyWay.contrast;
  u.starBrightness.value = look.stars.brightness;
  u.starSize.value = look.stars.size;
  u.twinkle.value = look.stars.twinkle;
  u.starColour.value = look.stars.colour;
  setAurora(u, look.kp);
  u.auroraBrightness.value = look.aurora.brightness;
  u.moonSize.value = (look.moon.size * Math.PI) / 180;
  u.moonBrightness.value = look.moon.brightness;
  u.moonEarthshine.value = look.moon.earthshine;
  setColor(u.moonColour, look.moon.colour);
  u.moonHalo.value = look.moon.halo;
  u.moonHaloWidth.value = (look.moon.haloWidth * Math.PI) / 180;
  u.moonStrength.value = look.moon.light;
  u.moonDim.value = look.moon.dim;
  u.moonSky.value = look.moon.sky;
  u.moonKey.value = look.moon.key;
  u.meteorTail.value = look.meteors.tail;
  u.meteorBrightness.value = look.meteors.brightness;
  setColor(u.meteorColour, look.meteors.colour);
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

/** The aurora for a Kp value (SKY-4; the scene eases Kp when the live value arrives); `arrive` as in setMoon. */
export function setAurora(u: Uniforms, kp: number, arrive = 1) {
  const a = auroraFor(kp);
  u.auroraGain.value = a.gain * arrive;
  u.auroraReach.value = a.reach;
}

/** Glaslyn's water level in terrain.json, metres (the mist pools above it). */
const GLASLYN_LEVEL = 599.6;
