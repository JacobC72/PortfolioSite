/**
 * The scene for content pages, hydrated with `client:interaction` (interaction-directive.ts).
 * Astro renders islands with that directive on the server too; the scene only runs in a browser,
 * so this renders nothing until it has mounted there (as `client:only` would).
 */
import { useEffect, useState } from 'react';
import Scene, { type SceneProps } from './Scene';

export default function SceneOnInteraction(props: SceneProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <Scene {...props} /> : null;
}
