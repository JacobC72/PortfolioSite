/**
 * The dissertation's explainer (PG-2): a slider of how much smaller the stored vectors are made,
 * against the search quality each method keeps. Every word and number comes from site.yaml.
 */
import { useEffect, useState } from 'react';
import type { Site } from '../content/schemas';
import { stepsOf, valueAt } from './kept';

type Copy = Site['explainers']['compression'];

export default function Compression({ copy }: { copy: Copy }) {
  const steps = stepsOf(copy.methods);
  const [at, setAt] = useState(0);
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  const step = steps[at] ?? 0;
  const size = copy.size.replace('{times}', String(step));

  return (
    <div className="compression" data-hydrated={live ? '' : undefined} data-step={step}>
      <label>
        <span>{copy.slider}</span>
        <strong>{size}</strong>
        <input type="range" min={0} max={steps.length - 1} step={1} value={at} aria-valuetext={size} onChange={(e) => setAt(Number(e.target.value))} />
      </label>
      <p className="axis">{copy.axis}</p>
      <ul aria-live="polite">
        {copy.methods.map((m) => {
          const kept = valueAt(m, step);
          return (
            <li key={m.name} className={kept === undefined ? 'untested' : undefined}>
              <span className="method">{m.name}</span>
              <span className="kept">{kept === undefined ? copy.untested : `${kept}%`}</span>
              <span className="bar" aria-hidden="true">
                <span style={{ width: `${kept ?? 0}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
