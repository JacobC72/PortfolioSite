/**
 * `?perf=1` readout, in production builds too, so frame rates can be read on real devices
 * from the preview deploy. Numbers and codes only (fps · ms · tier · backend), no copy, so it
 * needs nothing from the content files. Updates twice a second outside React.
 */
import { useEffect, useRef } from 'react';
import type { SceneStats } from './store';

export default function PerfOverlay({ stats }: { stats: SceneStats }) {
  const el = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!el.current) return;
      el.current.textContent = `${stats.fps.toFixed(0)} fps · ${(stats.frameTime * 1000).toFixed(1)} ms · ${stats.tier} · ${stats.backend}`;
    }, 500);
    return () => window.clearInterval(id);
  }, [stats]);
  return (
    <output
      ref={el}
      data-testid="perf"
      style={{
        position: 'fixed',
        left: 8,
        bottom: 8,
        padding: '4px 8px',
        font: '12px/1.4 ui-monospace, monospace',
        color: '#cfe3ff',
        background: 'rgba(0, 0, 0, 0.6)',
        borderRadius: 4,
        pointerEvents: 'none',
        zIndex: 10,
      }}
    />
  );
}
