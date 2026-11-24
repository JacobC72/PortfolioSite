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
import { PerspectiveCamera, WebGPURenderer } from 'three/webgpu';
import type { Star } from './data/stars';
import { heightAt, gridToWorld, type Terrain } from './data/terrain';
import { compositionFor } from './look';
import { buildLakes } from './objects/lake';
import { buildSky } from './objects/sky';
import { buildStars } from './objects/stars';
import { buildTerrain } from './objects/terrain';
import type { QualityTier } from './params';
import PerfOverlay from './PerfOverlay';
import Post from './Post';
import { afterProbe, initialTier, pixelRatio, targetFps, TIERS } from './quality';
import { setSkyTime } from './shaders/uniforms';
import { createStore, loadMilkyWay, loadStars, loadTerrain, type SceneStore } from './store';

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

export default function Scene({ alt }: SceneProps) {
  const store = useMemo(
    () => createStore(window.location.search, window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    [],
  );
  const [tier, setTier] = useState<QualityTier>(() => startingTier(store));
  const [data, setData] = useState<{ terrain: Terrain; stars: Star[] } | null>(null);
  useEffect(() => {
    // The Milky Way size is chosen once, from the starting tier.
    const small = TIERS[startingTier(store)].milkyWay === '2k';
    void Promise.all([loadTerrain(), loadStars(), loadMilkyWay(store.uniforms.milkyWayMap, small)]).then(([terrain, stars]) =>
      setData({ terrain, stars }),
    );
  }, [store]);
  store.stats.tier = tier;

  return (
    <div className="scene" role="img" aria-label={alt}>
      <Canvas
        gl={async (props) => {
          const renderer = new WebGPURenderer({ ...(props as object), antialias: true });
          await renderer.init();
          store.stats.backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
          return renderer;
        }}
        camera={{ near: 5, far: 90000, fov: 42 }}
        dpr={pixelRatio(tier, window.devicePixelRatio)}
      >
        {data && <World store={store} terrain={data.terrain} catalogue={data.stars} tier={tier} onTier={setTier} />}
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
  terrain: Terrain;
  catalogue: Star[];
  tier: QualityTier;
  onTier: (t: QualityTier) => void;
}

function World({ store, terrain, catalogue, tier, onTier }: WorldProps) {
  const u = store.uniforms;
  const settings = TIERS[tier];
  const ribbons = Math.min(store.look.aurora.ribbons, settings.ribbons);
  const extra = Math.round(store.look.stars.extra * settings.extraStars);
  const sky = useMemo(() => buildSky(u, ribbons), [u, ribbons]);
  const ground = useMemo(() => buildTerrain(terrain, u), [terrain, u]);
  const lakes = useMemo(() => buildLakes(terrain, u, settings.reflection), [terrain, u, settings.reflection]);
  const stars = useMemo(() => buildStars(catalogue, extra, store.params.seed, u), [catalogue, extra, store.params.seed, u]);
  const frames = useRef(0);
  const skyTime = useRef('');
  const probe = useRef({ elapsed: 0, samples: [] as number[], stepDowns: 0 });
  const camera = useThree((s) => s.camera) as PerspectiveCamera;

  // A new tier restarts the probe.
  useEffect(() => {
    probe.current.elapsed = 0;
    probe.current.samples = [];
  }, [tier]);

  useFrame(({ size }, delta) => {
    if (!store.frozen) u.time.value += delta;
    store.stats.frame(delta);

    // Sky time: ?t= wins, then the look's hero time (the panel can change it). Live time is phase 5.
    const t = store.params.time?.toISOString() ?? store.look.heroTime;
    if (t !== skyTime.current) {
      const d = new Date(t);
      if (!Number.isNaN(d.getTime())) setSkyTime(u, d);
      skyTime.current = t;
    }

    // Place the camera for this composition (landscape or portrait).
    const c = compositionFor(store.look, size.width / size.height);
    const ex = store.look.terrain.exaggeration;
    const base = u.exaggerationBase.value;
    const groundY = (heightAt(terrain, c.east, c.north) - base) * ex + base;
    const p = gridToWorld(c.east, c.north);
    camera.position.set(p.x, groundY + c.height, p.z);
    // Bearing is clockwise from north; three.js yaw is counter-clockwise from -z (north).
    camera.rotation.set(c.pitch * DEG, -c.yaw * DEG, 0, 'YXZ');
    u.auroraAzimuth.value = c.auroraAzimuth * DEG;
    u.auroraWidth.value = c.auroraWidth * DEG;
    u.auroraBase.value = c.auroraBase * DEG;
    if (camera.fov !== c.fov) {
      camera.fov = c.fov;
      camera.updateProjectionMatrix();
    }
    sky.position.copy(camera.position);

    if (++frames.current === 3) window.__sceneReady = true;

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
      <Post u={u} withBloom={settings.bloom} />
    </>
  );
}
