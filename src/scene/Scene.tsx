/**
 * The scene island: one React Three Fiber canvas with a WebGPURenderer (WebGL 2 fallback).
 * Mounted with client:only, so none of this runs at build time.
 *
 * Quality: a starting tier from the device, then a frame-time probe that can step it down
 * (src/scene/quality.ts). In deterministic mode (SKY-7) the tier is fixed and there is no probe.
 * The render loop is requestAnimationFrame, which browsers pause in hidden tabs.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Euler, type Mesh, PerspectiveCamera, Quaternion, Vector3, WebGPURenderer } from 'three/webgpu';
import type { Star } from './data/stars';
import { CAMERA_GROUND, gridToWorld } from './data/terrain';
import { SCENE_FAILED, SCENE_READY, SKY_STATE } from './events';
import { compositionFor, LOOK, PORTRAIT_BELOW } from './look';
import { composeMoon, moonAt, type MoonState } from './astro/moon';
import { makeMeteor, MeteorClock, meteorEnd, meteorEnvelope, showerBoost, type MeteorFrame } from './meteors';
import { streamFor } from './random';
import { moonTime, skyTime } from './sky-time';
import { buildLakes } from './objects/lake';
import { buildSignpost, loadSignpost } from './objects/signpost';
import { buildSky } from './objects/sky';
import { buildStars } from './objects/stars';
import { buildGround } from './objects/ground';
import type { QualityTier } from './params';
import PerfOverlay from './PerfOverlay';
import Post from './Post';
import { afterProbe, initialTier, isBuiltInIntel, pixelRatio, targetFps, TIERS } from './quality';
import { setAurora, setMoon, setSkyTime } from './shaders/uniforms';
import { fetchKp } from './kp';
import { turnTo } from '../sky/focus';
import { skyMap, type Corner } from '../sky/project';
import { cardInCamera } from './signpost';
import { getView } from './view';
import { createStore, loadMilkyWay, loadPictures, loadStars, type SceneStore } from './store';

const TuningPanel = import.meta.env.DEV ? lazy(() => import('./dev/TuningPanel')) : null;

declare global {
  interface Window {
    /** Set once the first complete frame has rendered; Playwright waits for it. */
    __sceneReady?: boolean;
  }
  interface Navigator {
    deviceMemory?: number;
  }
}

const DEG = Math.PI / 180;
/** Probe: skip the first frames (shader compiles), then measure this long. */
const PROBE_WARMUP = 0.75;
const PROBE_LENGTH = 2;
const MAX_STEP_DOWNS = 2;
/**
 * The load (LS-1). The scene shows once it runs smoothly: this many frames in a row under CALM_FRAME
 * seconds, or after CALM_WAIT anyway. Tonight's Kp may hold it back as long. It starts as the page's still
 * is, with no moon or aurora, and both arrive together over ARRIVE seconds, after the still has faded.
 */
const CALM_FRAMES = 6;
const CALM_FRAME = 0.05;
const CALM_WAIT = 2;
const ARRIVE_AFTER = 0.8;
const ARRIVE = 4;

export interface SceneProps {
  /** Text alternative for the canvas, from site.yaml. */
  alt: string;
}

function startingTier(store: SceneStore): QualityTier {
  if (store.params.quality) return store.params.quality;
  if (store.params.deterministic) return 'high';
  return initialTier({
    webgpu: 'gpu' in navigator,
    shortSide: Math.min(window.innerWidth, window.innerHeight),
    memory: navigator.deviceMemory,
    cores: navigator.hardwareConcurrency,
  });
}

/** Tells the page (the readout, SKY-5) which Kp the aurora shows; null when the live one failed. */
function announceKp(kp: number | null) {
  getView().kp = kp;
  window.dispatchEvent(new Event(SKY_STATE));
}

export default function Scene({ alt }: SceneProps) {
  const store = useMemo(
    () => createStore(window.location.search, window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    [],
  );
  const [tier, setTier] = useState<QualityTier>(() => startingTier(store));
  const card = useMemo(() => buildSignpost(store.uniforms), [store]);
  const [data, setData] = useState<{ stars: Star[] } | null>(null);
  useEffect(() => {
    // The shaders need only the small star file, so they compile while the pictures download (Post.tsx).
    void loadStars().then((stars) => setData({ stars }));
    // The signpost is part of the first frame (and of the poster taken from it), so wait for it.
    const portrait = window.innerWidth / window.innerHeight < PORTRAIT_BELOW;
    void Promise.all([loadMilkyWay(store.uniforms.milkyWayMap), loadSignpost(card), loadPictures(store.uniforms, portrait)]).then(
      () => (store.load.pictures = true),
    );
  }, [store, card]);
  // The live Kp (SKY-4), once per visit, in parallel with the data; the aurora eases to it.
  useEffect(() => {
    if (!store.fetchKp) {
      announceKp(store.look.kp);
      return;
    }
    let current = true;
    void fetchKp().then((kp) => {
      if (!current) return;
      if (kp !== null) store.look.kp = kp;
      store.load.kpKnown = true;
      announceKp(kp);
    });
    return () => {
      current = false;
    };
  }, [store]);
  store.stats.tier = tier;

  return (
    <div className="scene" role="img" aria-label={alt}>
      <Canvas
        gl={async (props) => {
          // No multisampling: it only smooths the edges of shapes, and every edge here is in a picture.
          const renderer = new WebGPURenderer({ ...(props as object), antialias: false });
          try {
            await renderer.init();
          } catch (e) {
            // Neither WebGPU nor WebGL 2: the landing keeps its poster and says so (LS-1).
            window.dispatchEvent(new Event(SCENE_FAILED));
            throw e;
          }
          const gpu = (renderer.backend as { device?: GPUDevice }).device?.adapterInfo;
          if (!store.params.quality && !store.params.deterministic && isBuiltInIntel(gpu)) setTier('low');
          store.stats.backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
          return renderer;
        }}
        camera={{ near: 5, far: 90000, fov: 42 }}
        dpr={pixelRatio(tier, window.devicePixelRatio)}
      >
        {data && <World store={store} catalogue={data.stars} card={card.mesh} tier={tier} onTier={setTier} />}
      </Canvas>
      {store.params.perf && <PerfOverlay stats={store.stats} />}
      {TuningPanel && (
        <Suspense fallback={null}>
          <TuningPanel store={store} />
        </Suspense>
      )}
    </div>
  );
}

interface WorldProps {
  store: SceneStore;
  catalogue: Star[];
  /** The signpost card, placed in front of the camera every frame. */
  card: Mesh;
  tier: QualityTier;
  onTier: (t: QualityTier) => void;
}

/** The card's corners in its own frame (top left, top right, bottom right, bottom left). */
const CARD_CORNERS = [new Vector3(-0.5, 0.5, 0), new Vector3(0.5, 0.5, 0), new Vector3(0.5, -0.5, 0), new Vector3(-0.5, -0.5, 0)];
const scratch = new Vector3();
/**
 * The sky region (SKY-2, SN-2): a plane filling the frustum of the camera at rest in the sky.
 * Far away, so like the real stars it turns with the view but hardly shifts with parallax's step.
 */
const SKY_DISTANCE = 20000;
const SKY_CORNERS = [
  [-1, 1],
  [1, 1],
  [-1, -1],
] as const; // top left, top right, bottom left
const restSky = new Euler();
const restQuat = new Quaternion();
const restPos = new Vector3();
const turnQuat = new Quaternion();
const turnAxis = new Vector3();
/** Parallax at full offset: metres of camera shift, and degrees of turn. */
const PARALLAX_STEP = 0.35;
const PARALLAX_TURN = 0.8;

/** A unit world direction through a point of the screen (normalised device coordinates). */
function directionThrough(camera: PerspectiveCamera, x: number, y: number, out: Vector3): Vector3 {
  return out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
}

function World({ store, catalogue, card, tier, onTier }: WorldProps) {
  const u = store.uniforms;
  const settings = TIERS[tier];
  const ribbons = Math.min(store.look.aurora.ribbons, settings.ribbons);
  const extra = store.look.stars.extra;
  const sky = useMemo(() => buildSky(u, ribbons), [u, ribbons]);
  const ground = useMemo(() => buildGround(u), [u]);
  const lakes = useMemo(() => buildLakes(u), [u]);
  const stars = useMemo(() => buildStars(catalogue, extra, store.params.seed, u, skyTime(store.params.time, store.look.heroTime, LOOK.heroTime)), [catalogue, extra, store, u]);
  const load = useRef({ waited: 0, calm: 0, arrived: store.frozen ? 1 : 0, since: 0 });
  const moon = useRef<MoonState | null>(null);
  const appliedTime = useRef('');
  const appliedMoon = useRef('');
  const shownKp = useRef(store.look.kp);
  const probe = useRef({ elapsed: 0, samples: [] as number[], stepDowns: 0 });
  // Shooting stars (SKY-6): seeded, more often near a shower's peak (the date when the page opened).
  const meteors = useMemo(() => {
    const rand = streamFor(store.params.seed, 'meteors');
    const boost = showerBoost(new Date());
    const fixed = store.params.meteor;
    return {
      boost,
      clock: store.meteors === 'live' ? new MeteorClock(rand, store.look.meteors, boost) : null,
      fixed: fixed === null ? null : ({ meteor: makeMeteor(rand), progress: fixed, fresh: true } as MeteorFrame),
    };
  }, [store]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;

  // A new tier restarts the probe.
  useEffect(() => {
    probe.current.elapsed = 0;
    probe.current.samples = [];
  }, [tier]);

  useFrame(({ size, viewport: { dpr } }, delta) => {
    if (!store.frozen) u.time.value += delta;
    store.stats.frame(delta);

    // Sky time: ?t=, then the look's hero time (the panel can change it; src/scene/sky-time.ts).
    const d = skyTime(store.params.time, store.look.heroTime, LOOK.heroTime);
    const t = d.toISOString();
    if (t !== appliedTime.current) {
      setSkyTime(u, d);
      appliedTime.current = t;
      getView().skyTime = t;
    }
    // The moon's phase is real (SKY-3): ?moon=, then ?t=, then the clock. It stands at the look's
    // composed spot, its lit side as the real sun lights it.
    const mt = moonTime(store.params.moonTime, store.params.time, Date.now()).getTime();
    const spot = compositionFor(store.look, size.width / size.height);
    const moonKey = `${mt}|${spot.moonAltitude}|${spot.moonBearing}`;
    if (moonKey !== appliedMoon.current) {
      const m = moonAt(new Date(mt));
      moon.current = composeMoon(m, spot.moonAltitude, spot.moonBearing);
      setMoon(u, moon.current, load.current.arrived);
      appliedMoon.current = moonKey;
      const before = getView().moon?.phase;
      getView().moon = { phase: m.phase, illuminated: m.illuminated, altitude: m.altitude };
      if (m.phase !== before) window.dispatchEvent(new Event(SKY_STATE));
    }
    // The moon, its light and the aurora arrive once the scene shows. A late frame can't make them jump.
    const ld = load.current;
    if (store.load.live && ld.arrived < 1) {
      ld.since += Math.min(delta, 0.05);
      const s = Math.min(1, Math.max(0, (ld.since - ARRIVE_AFTER) / ARRIVE));
      ld.arrived = s * s * (3 - 2 * s);
      if (moon.current) setMoon(u, moon.current, ld.arrived);
      setAurora(u, shownKp.current, ld.arrived);
    }
    // The aurora eases to a new Kp over a few seconds (the live value arriving late), or jumps when
    // frozen or before the scene shows.
    const kpTarget = store.look.kp;
    if (Math.abs(kpTarget - shownKp.current) > 1e-3) {
      shownKp.current = store.frozen || !store.load.live ? kpTarget : shownKp.current + (kpTarget - shownKp.current) * (1 - Math.exp(-delta / 1.5));
      setAurora(u, shownKp.current, ld.arrived);
    }

    // Place the camera for this composition (landscape or portrait).
    const c = compositionFor(store.look, size.width / size.height);
    const p = gridToWorld(c.east, c.north);
    camera.position.set(p.x, CAMERA_GROUND + c.height, p.z);
    // Bearing is clockwise from north; three.js yaw is counter-clockwise from -z (north).
    camera.rotation.set(c.pitch * DEG, -c.yaw * DEG, 0, 'YXZ');
    u.auroraAzimuth.value = c.auroraAzimuth * DEG;
    u.auroraWidth.value = c.auroraWidth * DEG;
    u.auroraBase.value = c.auroraBase * DEG;
    const aspect = size.width / size.height;
    sky.position.copy(camera.position);
    ground.position.copy(camera.position);
    u.eye.value.copy(camera.position);

    // The signpost card: fixed in the world in front of the resting camera, so it covers the
    // composition's rectangle at rest and moves with everything else when the view moves.
    const local = cardInCamera(c, c.fov, aspect);
    card.visible = !getView().hideSign;
    card.position.set(local.x, local.y, local.z).applyQuaternion(camera.quaternion).add(camera.position);
    card.quaternion.copy(camera.quaternion);
    card.scale.set(local.width, local.height, 1);

    // Look up (LU-1, LU-2): the page eases `lift` from 0 (ground) to 1 (sky); the camera tilts
    // by it, and the stars brighten a little as if the eyes were adjusting to the dark.
    const view = getView();
    restPos.copy(camera.position);
    const pitch = c.pitch + (c.skyPitch - c.pitch) * view.lift;
    // LS-5: parallax is a small step sideways and up (so the near signpost moves against the far
    // mountains) plus a slight turn, like looking through a window. It fades out as the view
    // zooms to a star (SN-3): through the narrow field the same turn would sweep the stars under
    // the cursor, so a hovered star slid away and back and its label flickered.
    const still = 1 - view.focus.zoom;
    const px = view.parallaxX * still;
    const py = view.parallaxY * still;
    camera.rotation.set(
      (pitch - py * PARALLAX_TURN * 0.6) * DEG,
      (-c.yaw - px * PARALLAX_TURN) * DEG,
      0,
      'YXZ',
    );
    // SN-3: the fly-to. The shortest turn from the rest sky view that puts the focused star on the
    // composition's focus point (beside the panel), and a narrower field, both scaled by zoom.
    let fov = c.fov;
    const focus = view.focus;
    if (focus.zoom > 0) {
      const rest = { yaw: c.yaw, pitch: c.skyPitch, fov: c.fov };
      const turn = turnTo(rest, aspect, focus.u, focus.v, c.focusX, c.focusY, store.look.focus.fovScale);
      turnQuat.setFromAxisAngle(turnAxis.set(...turn.axis), turn.angle * focus.zoom);
      camera.quaternion.premultiply(turnQuat);
      fov += (turn.fov - c.fov) * focus.zoom;
    }
    // The aspect is kept in step here too: React Three Fiber applies a resize to the camera a
    // frame or more late, and the signpost's text must match the card from the first frame.
    if (camera.fov !== fov || camera.aspect !== aspect) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    scratch.set(px * PARALLAX_STEP, -py * PARALLAX_STEP * 0.5, 0).applyQuaternion(camera.quaternion);
    camera.position.add(scratch);
    u.starBoost.value = 1 + (store.look.lookUp.starBoost - 1) * view.lift;

    // The shooting star: placed in the world where the screen shows it when it first appears (so
    // it stays put if the view moves), drawn by the dome shader (src/scene/shaders/meteor.ts).
    const flight = meteors.fixed ?? (store.frozen ? null : meteors.clock?.step(delta, meteors.boost) ?? null);
    if (flight) {
      if (flight.fresh) {
        view.meteors = (view.meteors ?? 0) + 1;
        camera.updateMatrixWorld();
        const end = meteorEnd(flight.meteor, aspect);
        directionThrough(camera, flight.meteor.start[0], flight.meteor.start[1], u.meteorStart.value);
        directionThrough(camera, end[0], end[1], u.meteorEnd.value);
        if (meteors.fixed) meteors.fixed = { ...meteors.fixed, fresh: false };
      }
      u.meteorHead.value = flight.progress;
      u.meteorGain.value = meteorEnvelope(flight.progress) * flight.meteor.brightness;
      // Width in CSS pixels, thinned on dense screens (a 3× phone would otherwise draw a rod).
      u.meteorWidth.value = (store.look.meteors.width * ((camera.fov * DEG) / size.height)) / Math.sqrt(dpr);
    } else {
      u.meteorGain.value = 0;
    }

    // Tell the page where the card is on screen, so the HTML text stays on its boards.
    if (view.onSign) {
      camera.updateMatrixWorld();
      card.updateMatrixWorld();
      const quad: number[] = [];
      for (const corner of CARD_CORNERS) {
        scratch.copy(corner).applyMatrix4(card.matrixWorld).project(camera);
        quad.push(((scratch.x + 1) / 2) * size.width, ((1 - scratch.y) / 2) * size.height);
      }
      view.onSign(quad);
    }

    // Tell the page where the sky region is on screen, so the constellations stay on the sky.
    if (view.onSky) {
      camera.updateMatrixWorld();
      restQuat.setFromEuler(restSky.set(c.skyPitch * DEG, -c.yaw * DEG, 0, 'YXZ'));
      const halfH = SKY_DISTANCE * Math.tan((c.fov * Math.PI) / 360);
      const halfW = halfH * aspect;
      // Three corners in the camera's frame give the whole flat region: it need not all be in front.
      const [tl, tr, bl] = SKY_CORNERS.map(([sx, sy]) => {
        scratch.set(sx * halfW, sy * halfH, -SKY_DISTANCE).applyQuaternion(restQuat).add(restPos).applyMatrix4(camera.matrixWorldInverse);
        return [scratch.x, scratch.y, scratch.z] as const;
      }) as [Corner, Corner, Corner];
      const e = camera.projectionMatrix.elements;
      view.onSky(skyMap(tl, tr, bl, e[0] ?? 1, e[5] ?? 1, size.width, size.height));
    }

    if (!store.load.live) {
      if (!store.load.warm) return;
      ld.waited += delta;
      ld.calm = delta < CALM_FRAME ? ld.calm + 1 : 0;
      const settled = (ld.calm >= CALM_FRAMES && store.load.kpKnown) || ld.waited > CALM_WAIT;
      if (!settled && !store.params.deterministic) return;
      store.load.live = true;
      window.__sceneReady = true;
      window.dispatchEvent(new Event(SCENE_READY));
    }

    // Frame-time probe: not in deterministic mode, not when a tier is forced.
    const pr = probe.current;
    if (store.params.deterministic || store.params.quality || pr.stepDowns >= MAX_STEP_DOWNS || tier === 'low') return;
    pr.elapsed += delta;
    if (pr.elapsed < PROBE_WARMUP) return;
    pr.samples.push(delta);
    if (pr.elapsed < PROBE_WARMUP + PROBE_LENGTH) return;
    const next = afterProbe(tier, pr.samples, targetFps({ shortSide: Math.min(size.width, size.height) }));
    pr.samples = [];
    pr.elapsed = -Infinity; // done unless the tier changes
    if (next !== tier) {
      pr.stepDowns++;
      onTier(next);
    }
  });

  return (
    <>
      <primitive object={sky} />
      <primitive object={stars} />
      <primitive object={ground} />
      <primitive object={lakes} />
      <primitive object={card} />
      <Post store={store} withBloom={settings.bloom} />
    </>
  );
}
