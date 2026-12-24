/**
 * Shooting stars (SKY-6, LS-7): when the next one comes, what it looks like, and how much more
 * often they come near the peaks of the major meteor showers. Pure, so it is unit tested; the
 * scene turns a meteor's screen path into sky directions and the dome shader draws it.
 *
 * On a quiet night one comes every 20 to 60 s (LS-7). Near a shower's peak the wait is
 * divided by the shower's boost: up to about 4× at the Geminids, so even then nothing hurries.
 */

export interface Shower {
  name: string;
  /** Peak, month (1–12) and day; close enough to the real peak every year. */
  month: number;
  day: number;
  /** Full width at half maximum of the activity, days. */
  width: number;
  /** Zenithal hourly rate at the peak (the International Meteor Organization's figures). */
  zhr: number;
}

/** The major showers (approximate IMO peaks, widths and rates). */
export const SHOWERS: readonly Shower[] = [
  { name: 'Quadrantids', month: 1, day: 4, width: 0.7, zhr: 110 },
  { name: 'Lyrids', month: 4, day: 22, width: 1.5, zhr: 18 },
  { name: 'Eta Aquariids', month: 5, day: 6, width: 5, zhr: 50 },
  { name: 'Perseids', month: 8, day: 12, width: 3, zhr: 100 },
  { name: 'Orionids', month: 10, day: 21, width: 5, zhr: 20 },
  { name: 'Leonids', month: 11, day: 17, width: 2, zhr: 15 },
  { name: 'Geminids', month: 12, day: 14, width: 2, zhr: 150 },
];

/** A shower's peak ZHR divided by this is how many extra quiet-night rates it adds at its peak. */
const ZHR_PER_BOOST = 50;
const DAY = 86_400_000;
const YEAR = 365.2422;

/** Days from `date` to the shower's nearest peak (in this, the last or the next year). */
function daysFromPeak(date: Date, s: Shower): number {
  const y = date.getUTCFullYear();
  let best = Infinity;
  for (const year of [y - 1, y, y + 1]) {
    const d = (date.getTime() - Date.UTC(year, s.month - 1, s.day)) / DAY;
    if (Math.abs(d) < Math.abs(best)) best = d;
  }
  return Math.abs(best) > YEAR / 2 ? Infinity : best;
}

/** How many times more often shooting stars come on this date than on a quiet night (1 or more). */
export function showerBoost(date: Date): number {
  let boost = 1;
  for (const s of SHOWERS) {
    const d = daysFromPeak(date, s);
    boost += (s.zhr / ZHR_PER_BOOST) * Math.exp((-4 * Math.LN2 * d * d) / (s.width * s.width));
  }
  return boost;
}

/** The quiet-night wait between shooting stars, seconds (look.meteors). */
export interface MeteorTiming {
  gapMin: number;
  gapMax: number;
}

/** Shooting stars per minute on this date, on average. */
export function meteorsPerMinute(date: Date, t: MeteorTiming): number {
  return (60 / ((t.gapMin + t.gapMax) / 2)) * showerBoost(date);
}

/** Seconds until the next shooting star; never so short that two overlap. */
export function nextGap(rand: () => number, boost: number, t: MeteorTiming): number {
  return Math.max(MIN_GAP, (t.gapMin + rand() * (t.gapMax - t.gapMin)) / boost);
}
const MIN_GAP = 3;

/**
 * One shooting star's path on screen. `start` is in normalised device coordinates (x, y in −1 to
 * 1, y up); `angle` (radians, from +x, counter-clockwise) and `length` are in units of the screen's
 * height, so the path keeps its shape at any aspect.
 */
export interface Meteor {
  start: [number, number];
  angle: number;
  length: number;
  /** Seconds from first light to gone. */
  duration: number;
  /** 0.5 to 1, times the look's brightness. */
  brightness: number;
}

const DEG = Math.PI / 180;

/** A new shooting star, in the upper part of the frame (clear of the ridge on the ground), falling at a slant. */
export function makeMeteor(rand: () => number): Meteor {
  const down = -90 * DEG;
  const slant = (25 + rand() * 45) * DEG * (rand() < 0.5 ? -1 : 1);
  return {
    start: [-0.75 + rand() * 1.5, 0.35 + rand() * 0.55],
    angle: down + slant,
    length: 0.15 + rand() * 0.25,
    duration: 0.5 + rand() * 0.6,
    brightness: 0.5 + rand() * 0.5,
  };
}

/** The end of a meteor's path in normalised device coordinates, for a screen of this aspect. */
export function meteorEnd(m: Meteor, aspect: number): [number, number] {
  // NDC spans 2 units of height and 2 units of width: a height unit is 2 in y and 2 / aspect in x.
  return [m.start[0] + (Math.cos(m.angle) * m.length * 2) / aspect, m.start[1] + Math.sin(m.angle) * m.length * 2];
}

/** How bright a meteor is at `progress` (0 to 1): a quick rise and a longer fade. */
export function meteorEnvelope(progress: number): number {
  if (progress <= 0 || progress >= 1) return 0;
  return progress < 0.15 ? progress / 0.15 : Math.pow((1 - progress) / 0.85, 1.5);
}

/**
 * Whether shooting stars come: `fixed` shows one stopped in place (`?meteor=`, for screenshots);
 * deterministic mode has none otherwise (SKY-7), and reduced motion never has any.
 */
export function meteorMode(o: { deterministic: boolean; fixed: number | null; reducedMotion: boolean }): 'live' | 'fixed' | 'off' {
  if (o.fixed !== null) return 'fixed';
  if (o.deterministic || o.reducedMotion) return 'off';
  return 'live';
}

export interface MeteorFrame {
  meteor: Meteor;
  /** 0 to 1 along its path. */
  progress: number;
  /** True on the frame it first appears (the scene places it then). */
  fresh: boolean;
}

/**
 * The clock that sends the shooting stars, one at a time. `step` with the frame's seconds; it
 * returns the meteor in flight, or null between them.
 */
export class MeteorClock {
  private wait: number;
  private flying: { meteor: Meteor; age: number } | null = null;

  constructor(
    private readonly rand: () => number,
    private readonly timing: MeteorTiming,
    boost: number,
  ) {
    this.wait = nextGap(rand, boost, timing);
  }

  step(delta: number, boost: number): MeteorFrame | null {
    if (this.flying) {
      this.flying.age += delta;
      if (this.flying.age < this.flying.meteor.duration) {
        return { meteor: this.flying.meteor, progress: this.flying.age / this.flying.meteor.duration, fresh: false };
      }
      this.flying = null;
      this.wait = nextGap(this.rand, boost, this.timing);
      return null;
    }
    this.wait -= delta;
    if (this.wait > 0) return null;
    this.flying = { meteor: makeMeteor(this.rand), age: 0 };
    return { meteor: this.flying.meteor, progress: 0, fresh: true };
  }
}
