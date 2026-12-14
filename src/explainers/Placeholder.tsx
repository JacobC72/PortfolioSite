/**
 * A stand-in explainer (PG-2): marks where a research page's interactive explainer goes until the
 * real one is built (the dissertation's is phase 7). It is a real React island, so it also proves
 * the wiring: it renders on the server, hydrates when scrolled into view, and its slider works.
 * Its only text is the placeholder token.
 */
import { useEffect, useState } from 'react';

const PLACEHOLDER = '[Placeholder]';

export default function Placeholder() {
  const [value, setValue] = useState(50);
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  return (
    // data-value lets a test see React handle the slider (there is nothing visible to move yet).
    <div className="explainer-placeholder" data-hydrated={live ? '' : undefined} data-value={value}>
      <input type="range" min={0} max={100} value={value} aria-label={PLACEHOLDER} onChange={(e) => setValue(Number(e.target.value))} />
      <p>{PLACEHOLDER}</p>
    </div>
  );
}
