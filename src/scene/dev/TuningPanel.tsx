/**
 * Dev-only tuning panel (leva). Imported lazily under import.meta.env.DEV, so it never
 * reaches the production bundle. Edits store.look in place; "Copy look" copies a LOOK
 * literal to paste into src/scene/look.ts.
 */
import { button, folder, Leva, useControls } from 'leva';
import { useState } from 'react';
import type { Composition, Look } from '../look';
import type { SceneStore } from '../store';
import ReferenceOverlay from './ReferenceOverlay';

type Range = { min: number; max: number; step: number };
/** leva's input schema (not exported by leva itself). */
type Schema = Parameters<typeof folder>[0];

const COMPOSITION_RANGES: Record<keyof Composition, Range> = {
  east: { min: 258000, max: 267000, step: 10 },
  north: { min: 350000, max: 358000, step: 10 },
  height: { min: 1, max: 400, step: 1 },
  yaw: { min: 180, max: 360, step: 0.5 },
  pitch: { min: -20, max: 60, step: 0.25 },
  fov: { min: 15, max: 100, step: 0.5 },
  auroraAzimuth: { min: 120, max: 400, step: 1 },
  auroraWidth: { min: 10, max: 180, step: 1 },
  auroraBase: { min: -5, max: 30, step: 0.25 },
  skyPitch: { min: 20, max: 90, step: 0.5 },
  focusX: { min: 0, max: 1, step: 0.01 },
  focusY: { min: 0, max: 1, step: 0.01 },
  signX: { min: -0.2, max: 1.2, step: 0.001 },
  signTop: { min: 0, max: 1, step: 0.001 },
  signHeight: { min: 0.1, max: 2, step: 0.001 },
};

const RANGES: Record<string, Range> = {
  kp: { min: 0, max: 9, step: 0.1 },
  exaggeration: { min: 0.5, max: 2.5, step: 0.01 },
  hazeDensity: { min: 0, max: 1, step: 0.005 },
  layering: { min: 0, max: 1, step: 0.01 },
  skylight: { min: 0, max: 2, step: 0.01 },
  glowHeight: { min: 1, max: 60, step: 0.5 },
  reflectivity: { min: 0, max: 1, step: 0.01 },
  exposure: { min: 0, max: 10, step: 0.05 },
  lift: { min: 0, max: 0.1, step: 0.001 },
  saturation: { min: 0, max: 1.5, step: 0.01 },
  brightness: { min: 0, max: 4, step: 0.05 },
  size: { min: 0.5, max: 8, step: 0.1 },
  twinkle: { min: 0, max: 1, step: 0.01 },
  colour: { min: 0, max: 1, step: 0.01 },
  extra: { min: 0, max: 80000, step: 1000 },
  boost: { min: 1, max: 10, step: 0.1 },
  ripple: { min: 0, max: 0.02, step: 0.0005 },
  sheen: { min: 0, max: 1, step: 0.01 },
  key: { min: 0, max: 2, step: 0.01 },
  keyAzimuth: { min: 0, max: 360, step: 1 },
  keyElevation: { min: 0, max: 90, step: 1 },
  ribbons: { min: 0, max: 4, step: 1 },
  level: { min: -20, max: 200, step: 1 },
  thickness: { min: 5, max: 300, step: 1 },
  density: { min: 0, max: 3, step: 0.01 },
  vignette: { min: 0, max: 1, step: 0.01 },
  grain: { min: 0, max: 0.1, step: 0.001 },
  bloom: { min: 0, max: 2, step: 0.01 },
};

/** Builds leva inputs for one section of the look, writing changes straight into it. */
function inputsFor(section: object, ranges: Record<string, Range>, onChange: () => void, prefix = ''): Schema {
  const values = section as Record<string, unknown>;
  const inputs: Schema = {};
  for (const [key, value] of Object.entries(values)) {
    // Numbers get sliders; strings get colour pickers ("#…") or text fields (the hero time).
    const set = (v: number | string) => {
      values[key] = v;
      onChange();
    };
    // leva needs keys unique across folders, hence the prefix.
    if (typeof value === 'number') {
      inputs[prefix + key] = { value, ...(ranges[key] ?? { step: 0.01 }), onChange: set, transient: true };
    } else if (typeof value === 'string') {
      inputs[prefix + key] = { value, onChange: set, transient: true };
    }
  }
  return inputs;
}

export default function TuningPanel({ store }: { store: SceneStore }) {
  const look: Look = store.look;
  // Automated browsers (Playwright screenshots) get a clean frame: no panel, no guides.
  const automated = navigator.webdriver;
  const forceGuides = new URLSearchParams(window.location.search).get('guides') === '1';
  const [overlay, setOverlay] = useState({ show: false, opacity: 0.5, guides: !automated || forceGuides });

  useControls(() => ({
    Reference: folder({
      show: { value: overlay.show, onChange: (v: boolean) => setOverlay((o) => ({ ...o, show: v })) },
      opacity: { value: overlay.opacity, min: 0, max: 1, step: 0.05, onChange: (v: number) => setOverlay((o) => ({ ...o, opacity: v })) },
      guides: { value: overlay.guides, onChange: (v: boolean) => setOverlay((o) => ({ ...o, guides: v })) },
    }),
    Sky: folder({
      ...inputsFor(look, RANGES, store.update),
      ...inputsFor(look.sky, RANGES, store.update),
    }),
    'Milky Way': folder(inputsFor(look.milkyWay, RANGES, store.update)),
    // "extra" (faint star count) takes effect on reload: it rebuilds the star geometry.
    Stars: folder(inputsFor(look.stars, RANGES, store.update)),
    Landscape: folder(inputsFor(look.landscape, COMPOSITION_RANGES, store.update, 'L '), { collapsed: true }),
    Portrait: folder(inputsFor(look.portrait, COMPOSITION_RANGES, store.update, 'P '), { collapsed: true }),
    Terrain: folder(inputsFor(look.terrain, RANGES, store.update), { collapsed: true }),
    Lake: folder(inputsFor(look.lake, RANGES, store.update, 'W '), { collapsed: true }),
    // "ribbons" takes effect on reload (it changes the shader).
    Aurora: folder(inputsFor(look.aurora, RANGES, store.update, 'A '), { collapsed: true }),
    Moon: folder(
      inputsFor(
        look.moon,
        {
          altitude: { min: 0, max: 60, step: 0.5 },
          bearing: { min: 150, max: 320, step: 0.5 },
          size: { min: 0.1, max: 3, step: 0.05 },
          brightness: { min: 0, max: 8, step: 0.05 },
          earthshine: { min: 0, max: 0.3, step: 0.005 },
          halo: { min: 0, max: 1, step: 0.01 },
          haloWidth: { min: 0.5, max: 30, step: 0.5 },
          light: { min: 0, max: 2, step: 0.01 },
          dim: { min: 0, max: 1, step: 0.01 },
          sky: { min: 0, max: 3, step: 0.01 },
          key: { min: 0, max: 3, step: 0.01 },
        },
        store.update,
        'Mo ',
      ),
      { collapsed: true },
    ),
    Meteors: folder(
      inputsFor(
        look.meteors,
        {
          gapMin: { min: 1, max: 120, step: 1 },
          gapMax: { min: 1, max: 180, step: 1 },
          brightness: { min: 0, max: 10, step: 0.05 },
          width: { min: 0.5, max: 5, step: 0.05 },
          tail: { min: 0.05, max: 1, step: 0.01 },
        },
        store.update,
        'Me ',
      ),
      { collapsed: true },
    ),
    Mist: folder(inputsFor(look.mist, RANGES, store.update, 'M '), { collapsed: true }),
    'Look up': folder(inputsFor(look.lookUp, { starBoost: { min: 1, max: 2, step: 0.01 } }, store.update, 'U '), { collapsed: true }),
    Focus: folder(inputsFor(look.focus, { fovScale: { min: 0.3, max: 1, step: 0.01 } }, store.update, 'F '), { collapsed: true }),
    Signpost: folder(inputsFor(look.signpost, { ...RANGES, exposure: { min: 0, max: 3, step: 0.01 }, glow: { min: 0, max: 2, step: 0.01 } }, store.update, 'S '), {
      collapsed: true,
    }),
    Post: folder(inputsFor(look.post, RANGES, store.update, 'FX '), { collapsed: true }),
    'Copy look': button(() => {
      void navigator.clipboard.writeText(`export const LOOK: Look = ${JSON.stringify(look, null, 2)};\n`);
    }),
  }));

  return (
    <>
      <Leva collapsed={false} hidden={automated} titleBar={{ title: 'Look' }} />
      <ReferenceOverlay {...overlay} />
    </>
  );
}
