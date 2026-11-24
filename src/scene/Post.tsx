/**
 * Post-processing: exposure, optional bloom (high tier), vignette, AgX tone mapping, then film
 * grain in display space. The grain is seeded from the screen position and the scene's own
 * animation time, so it is frozen in deterministic mode (three's FilmNode uses the global clock).
 * Takes over rendering from R3F (a useFrame with priority 1).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { float, floor, hash, mix, pass, renderOutput, screenCoordinate, screenUV, smoothstep, vec4 } from 'three/tsl';
import { AgXToneMapping, RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import type { Uniforms } from './shaders/uniforms';

export default function Post({ u, withBloom }: { u: Uniforms; withBloom: boolean }) {
  const { gl, scene, camera } = useThree();
  const renderer = gl as unknown as WebGPURenderer;

  const pipeline = useMemo(() => {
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
    return p;
  }, [renderer, scene, camera, u, withBloom]);

  useEffect(() => {
    renderer.toneMapping = AgXToneMapping;
    return () => pipeline.dispose();
  }, [renderer, pipeline]);

  useFrame(() => {
    pipeline.render();
  }, 1);

  return null;
}
