/**
 * The baked look of the scene. The dev tuning panel edits a live copy of these values;
 * its "Copy look" button produces a replacement for LOOK to paste here.
 * Colours are linear-ish sRGB hex strings; angles are degrees.
 */

import type { SignPlacement } from './signpost';

/**
 * One art-directed camera, and where the signpost stands
 * in its frame (signX, signTop, signHeight: see SignPlacement).
 */
export interface Composition extends SignPlacement {
  /** OS grid easting and northing of the camera, metres. */
  east: number;
  north: number;
  /** Camera height above the ground beneath it, metres. */
  height: number;
  /** Compass bearing the camera faces (270 = west). */
  yaw: number;
  /** Degrees above the horizon. */
  pitch: number;
  /** Vertical field of view. */
  fov: number;
  /** Bearing of the aurora's centre, and its width in degrees of azimuth. */
  auroraAzimuth: number;
  auroraWidth: number;
  /**
   * Elevation of the curtains' lower edge, degrees: just under the ridge behind them, so they
   * rise from behind it. Per composition, since each frames a different stretch of ridge.
   */
  auroraBase: number;
  /** Pitch after looking up (LU-1), degrees: high enough that the ridge leaves the frame. */
  skyPitch: number;
  /**
   * Where an opened star lands on screen (SN-3), as fractions of the width and height: beside
   * the panel (landscape: the middle of the sky left of it; portrait: the strip above the sheet).
   */
  focusX: number;
  focusY: number;
}

export interface Look {
  /**
   * The composed sky time: the stars and the Milky Way always show this night unless ?t= is given
   * (not the live time; see src/scene/sky-time.ts). The panel can edit it.
   */
  heroTime: string;
  /**
   * The hero Kp: the aurora on posters and on deterministic links without ?kp=. A live visit
   * uses the real Kp instead (SKY-4; src/scene/kp.ts).
   */
  kp: number;
  landscape: Composition;
  portrait: Composition;
  terrain: {
    exaggeration: number;
    /** Colour of the nearest ground, and of the haze it fades into with distance. */
    near: string;
    haze: string;
    /** Haze per kilometre (exponential). */
    hazeDensity: number;
    /** 0 = continuous haze; higher values step the haze into silhouette layers. */
    layering: number;
    /** Brightness of the faint skylight on slopes facing the sky. */
    skylight: number;
    /** A soft key light (moonlight-like) so ridges and cwm walls read: strength, colour, direction. */
    key: number;
    keyColour: string;
    /** Compass bearing the key light comes from, and its elevation, degrees. */
    keyAzimuth: number;
    keyElevation: number;
  };
  sky: {
    zenith: string;
    horizon: string;
    /** Height of the horizon glow, in degrees. */
    glowHeight: number;
  };
  /** The Gaia Milky Way texture, graded in the sky shader. */
  milkyWay: {
    /** Brightness multiplier after the lift is removed. */
    exposure: number;
    /** Subtracted before exposure, so the faint all-sky glow drops to black. */
    lift: number;
    /** 0 = grey, 1 = Gaia's own colour. */
    saturation: number;
    /** Multiplies the colour (a cool cast reads as night). */
    tint: string;
    /**
     * An astrophoto colour ramp by brightness, replacing Gaia's near-grey colour: the faint outer
     * glow takes `glow`, the bright core `core` (brightness is kept; only the hue changes).
     */
    glow: string;
    core: string;
    /** Brightness (after exposure) at which the colour has fully turned to `core`. */
    coreLevel: number;
    /** 0 = Gaia's colour (graded by saturation and tint), 1 = the full ramp. */
    colourise: number;
  };
  stars: {
    /** Brightness of a magnitude 1.5 star; fainter stars scale from it. */
    brightness: number;
    /** Size in thousandths of the screen height. */
    size: number;
    /** Twinkle strength at the horizon (it fades to a quarter at the zenith). */
    twinkle: number;
    /** 0 = white, 1 = full blackbody colour from B−V. */
    colour: number;
    /** Extra faint stars along the galactic plane at the high tier (medium and low use a fraction). */
    extra: number;
  };
  lake: {
    /** 0 = dark water, 1 = a full Fresnel mirror of the sky. */
    reflectivity: number;
    /** Multiplies the Fresnel term, so the water reads brighter than physics alone gives from above. */
    boost: number;
    /** Ripple strength (distortion of the reflection, in screen fractions). */
    ripple: number;
    /**
     * Sky sheen mixed over the planar reflection (0–1). From above, Glaslyn mirrors the dark
     * cliffs, which reads as a hole; a sheen of sky makes it read as water.
     */
    sheen: number;
    /** Multiplies the reflection, so the water reads brighter than the ground around it. */
    brightness: number;
  };
  aurora: {
    /** Overall brightness at Kp 9 (Kp scales it down; below Kp ~2 there is none). */
    brightness: number;
    /** Curtains layered one behind another (quality tiers lower this). */
    ribbons: number;
  };
  /**
   * The moon (SKY-3): tonight's phase at its real place. Its light is mildly realistic: it dims the faint stars and the Milky Way a little and lifts the ground, capped so
   * a full moon never washes out the hero Milky Way.
   */
  moon: {
    /**
     * Where the moon stands, degrees: altitude and compass bearing. Composed, like the aurora: the real moon is in view only ~7% of the time; its phase and lit side are real.
     */
    altitude: number;
    bearing: number;
    /** Angular radius, degrees (the real moon's is 0.26; the scene's sky is exaggerated). */
    size: number;
    /** Brightness of the lit disc. */
    brightness: number;
    /** Brightness of the dark side (earthshine), as a fraction of the lit side. */
    earthshine: number;
    colour: string;
    /** Strength and width (degrees) of the glow round the moon, at full moon. */
    halo: number;
    haloWidth: number;
    /** Overall strength of the moonlight effects below (0 turns them off). */
    light: number;
    /** At full moonlight: how much the Milky Way and the faint stars dim (0 to 1, the cap). */
    dim: number;
    /** At full moonlight: how much the sky's glow brightens, and the terrain's key light. */
    sky: number;
    key: number;
  };
  /** Shooting stars (SKY-6, LS-7; timing and showers in src/scene/meteors.ts). */
  meteors: {
    /** The wait between them on a quiet night, seconds (showers divide it). */
    gapMin: number;
    gapMax: number;
    /** Brightness of the head at its peak (above 1 blooms). */
    brightness: number;
    colour: string;
    /** Width of the streak, pixels. */
    width: number;
    /** Length of the glowing trail behind the head, as a fraction of the path. */
    tail: number;
  };
  /** Ground mist: height fog that pools near Glaslyn's level and drifts. */
  mist: {
    /** Metres above Glaslyn's water level where the mist is densest. */
    level: number;
    /** Metres over which it thins out going up. */
    thickness: number;
    /** Density per kilometre of view distance, at the mist level. */
    density: number;
    colour: string;
  };
  /** The look-up transition (LU-1). */
  lookUp: {
    /** Star brightness multiplier once in the sky. */
    starBoost: number;
  };
  /** The fly-to (SN-3). */
  focus: {
    /** Field of view once flown in to a star, as a fraction of the rest one. */
    fovScale: number;
  };
  /** The signpost card in the foreground (src/scene/signpost.ts). */
  signpost: {
    /** Multiplies the image before the post chain's exposure and tone mapping. */
    exposure: number;
    /** 0 = the image's own colour, 1 = fully desaturated (night vision drains colour). */
    desaturate: number;
    /** Strength and colour of the lantern's light in the air around it. */
    glow: number;
    glowColour: string;
  };
  post: {
    /** Exposure before AgX tone mapping. */
    exposure: number;
    /** 0 = none, 1 = strong darkening at the corners. */
    vignette: number;
    /** Film grain strength (seeded, frozen in deterministic mode). */
    grain: number;
    /** Bloom strength on the brightest stars and the aurora (high tier only). */
    bloom: number;
  };
}

export const LOOK: Look = {
  // New moon, 12 August 2026, chosen with `npm run data:hero-time -- --left` (phase 1b): the
  // bright Sagittarius–Scutum stretch of the Milky Way rises upright about 16° left of the
  // summit (bearing 228°; the summit is at 244.5°).
  heroTime: '2026-08-12T00:30:00Z',
  kp: 5,
  // The slope north-east of Glaslyn (SH 620 548), eye 10 m up, about 110 m above the water.
  // Phase 1b turned the view left, away from Crib Goch, to match docs/reference/new-angle.png:
  // the summit sits about 70% across, the near Garnedd Ugain flank (too bright and too close
  // at yaw 256) is down to a sliver at the right edge, and a low ridge runs across the left
  // under open sky. The aurora is placed for looks, not physics: in that open sky, left of the
  // Milky Way, rising from behind the ridge.
  landscape: {
    east: 262000,
    north: 354850,
    height: 10,
    yaw: 226,
    pitch: 8,
    fov: 55,
    auroraAzimuth: 203,
    auroraWidth: 40,
    auroraBase: 2,
    // The summit is about 17° up from here; with a 55° field the ridge clears the frame above 45°.
    skyPitch: 58,
    // The panel takes the right ~40%: the star lands in the middle of the sky left of it.
    focusX: 0.3,
    focusY: 0.45,
    // The signpost in the lower left, over the dark near slope: post about 20% across, boards
    // from about 40% to 92% of the height, its foot out of frame.
    signX: 0.207,
    signTop: 0.31,
    signHeight: 0.824,
  },
  // Narrower frame: turned a little further left so the summit still sits right of centre, with
  // the aurora glowing from behind the ridge under the Milky Way (no room for it beside the band).
  portrait: {
    east: 262000,
    north: 354850,
    height: 10,
    yaw: 236,
    pitch: 10,
    fov: 70,
    auroraAzimuth: 225,
    auroraWidth: 22,
    auroraBase: 6,
    // A 70° field needs more: the ridge clears the frame above about 52°.
    skyPitch: 64,
    // The sheet covers the lower two thirds: the star lands in the strip of sky above it.
    focusX: 0.5,
    focusY: 0.16,
    // The signpost in the lower left, below the summit's ridge line, its lantern over the lake.
    signX: 0.43,
    signTop: 0.43,
    signHeight: 0.68,
  },
  terrain: {
    exaggeration: 1,
    near: '#07080c',
    haze: '#1a2236',
    hazeDensity: 0.12,
    layering: 0,
    skylight: 0.5,
    // From the south-west and fairly low: lights the summit's south ridge and the cwm wall
    // facing the camera, and leaves the Garnedd Ugain face (facing south-east) darker.
    key: 0.24,
    keyColour: '#6f86b8',
    keyAzimuth: 215,
    keyElevation: 22,
  },
  sky: {
    zenith: '#03050c',
    horizon: '#1c2740',
    glowHeight: 18,
  },
  milkyWay: {
    // The texture is sRGB, so its faint glow is tiny in linear light: keep the lift small.
    exposure: 1.4,
    lift: 0.028,
    saturation: 0.7,
    tint: '#c8d4ff',
    // Colourful, a little purple, not grey.
    glow: '#7c5ccc',
    core: '#ffc8dc',
    coreLevel: 0.35,
    colourise: 0.65,
  },
  stars: {
    brightness: 2.2,
    size: 3.4,
    twinkle: 0.35,
    colour: 0.6,
    extra: 60000,
  },
  lake: {
    reflectivity: 1,
    boost: 3,
    ripple: 0.004,
    sheen: 0.8,
    brightness: 2.4,
  },
  aurora: {
    brightness: 1,
    ribbons: 3,
  },
  moon: {
    altitude: 21,
    bearing: 233,
    size: 0.8,
    brightness: 2.5,
    earthshine: 0.025,
    colour: '#fff1dc',
    halo: 0.2,
    haloWidth: 5,
    light: 1,
    dim: 0.25,
    sky: 0.6,
    key: 0.8,
  },
  meteors: {
    gapMin: 20,
    gapMax: 60,
    brightness: 4,
    colour: '#e6eeff',
    width: 1.6,
    tail: 0.55,
  },
  mist: {
    level: 15,
    thickness: 35,
    density: 0.15,
    colour: '#141b2b',
  },
  lookUp: {
    starBoost: 1.15,
  },
  focus: {
    fovScale: 0.7,
  },
  // The generated image is lit like a studio shot: darkened and drained a little to sit in the night.
  signpost: {
    // AgX lifts dark tones a lot, so the multiplier has to be low to land near the ground's level.
    exposure: 0.16,
    desaturate: 0.2,
    glow: 0.28,
    glowColour: '#ffb060',
  },
  post: {
    exposure: 1.1,
    vignette: 0.35,
    grain: 0.025,
    bloom: 0.25,
  },
};

/** Portrait below this aspect ratio (width / height). */
export const PORTRAIT_BELOW = 1;

export function compositionFor(look: Look, aspect: number): Composition {
  return aspect < PORTRAIT_BELOW ? look.portrait : look.landscape;
}
