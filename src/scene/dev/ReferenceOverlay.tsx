/**
 * Dev-only overlay of the reference photo and the composition guide lines from the phase 1
 * plan. The photo is served from docs/reference/ by a dev-only middleware (astro.config.mjs),
 * so it never enters the build.
 */
import { GUIDES } from './guides';

export interface ReferenceOverlayProps {
  show: boolean;
  opacity: number;
  guides: boolean;
}

export default function ReferenceOverlay({ show, opacity, guides }: ReferenceOverlayProps) {
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} aria-hidden="true">
      {show && (
        <img
          src="/__reference/star-gazing-llyn-ogwen.jpg"
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'cover', opacity }}
        />
      )}
      {guides && (
        <svg width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }}>
          {GUIDES.map((g) => (
            <line
              key={g.name}
              x1={g.x1}
              y1={g.y1}
              x2={g.x2}
              y2={g.y2}
              stroke={g.color}
              strokeWidth={1.5}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      )}
    </div>
  );
}
