/**
 * Post-processing: exposure, optional bloom (high tier), vignette, AgX tone mapping, then film
 * grain in display space. The grain is seeded from the screen position and the scene's own
 * animation time, so it is frozen in deterministic mode (three's FilmNode uses the global clock).
 * Takes over rendering from R3F (a useFrame with priority 1).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { float, floor, hash, mix, pass, renderOutput, screenCoordinate, screenUV, smoothstep, vec4 } from 'three/tsl';
import { AgXToneMapping, type Object3D, RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import type { SceneStore } from './store';

/** Resolves once the graphics chip has finished everything it was given (at once without WebGPU). */
async function gpuDone(renderer: WebGPURenderer): Promise<void> {
  await (renderer.backend as { device?: GPUDevice }).device?.queue.onSubmittedWorkDone();
}

export default function Post({ store, withBloom }: { store: SceneStore; withBloom: boolean }) {
  const u = store.uniforms;
  const { gl, scene, camera } = useThree();
  const renderer = gl as unknown as WebGPURenderer;

  const { pipeline, scenePass } = useMemo(() => {
    const scenePass = pass(scene, camera);
    let colour = scenePass.getTextureNode().rgb.mul(u.exposure);
    if (withBloom) {
      const glow = bloom(scenePass.getTextureNode(), 1, 0.4, 0.6);
      colour = colour.add(glow.rgb.mul(u.bloom));
    }
    const corner = screenUV.sub(0.5).length().mul(1.41);
    colour = colour.mul(mix(float(1), smoothstep(1.1, 0.25, corner), u.vignette));
    const display = renderOutput(vec4(colour, 1));
    // 24 grain frames per second of animation time; frozen when the time is frozen.
    const seed = screenCoordinate.x.add(screenCoordinate.y.mul(4099)).add(floor(u.time.mul(24)).mul(7919));
    const grain = hash(seed).sub(0.5).mul(u.grain);
    const p = new RenderPipeline(renderer);
    p.outputColorTransform = false; // renderOutput above does tone mapping and sRGB
    p.outputNode = vec4(display.rgb.add(grain), 1);
    return { pipeline: p, scenePass };
  }, [renderer, scene, camera, u, withBloom]);

  useEffect(() => {
    renderer.toneMapping = AgXToneMapping;
    return () => pipeline.dispose();
  }, [renderer, pipeline]);

  // LS-1: compile every shader before the first frame, off the main thread, while the page shows its
  // still. Compiled as they were first drawn, they froze the page for seconds. That includes what is
  // out of view now (the side of the ground), or it would hitch when a fly-to turns to it.
  const compiled = useRef(false);
  useEffect(() => {
    if (compiled.current) return;
    const culled: Object3D[] = [];
    scene.traverse((o) => {
      if (o.frustumCulled) culled.push(o);
      o.frustumCulled = false;
    });
    void scenePass
      .compileAsync(renderer)
      .catch(() => undefined) // then they compile as they are drawn, as before
      .then(() => {
        for (const o of culled) o.frustumCulled = true;
        compiled.current = true;
      });
  }, [renderer, scene, scenePass]);

  useFrame(() => {
    if (!compiled.current || !store.load.pictures) return;
    pipeline.render();
    if (++store.load.painted === 3) void gpuDone(renderer).finally(() => (store.load.warm = true));
  }, 1);

  return null;
}
