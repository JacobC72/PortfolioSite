/**
 * Composition targets measured from the reference photo (phase 1 plan), as fractions of the
 * frame with the origin top-left. Used by the dev overlay and scripts/compare-reference.mjs.
 */
export interface Guide {
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

export const GUIDES: Guide[] = [
  { name: 'sky line', x1: 0, y1: 0.58, x2: 1, y2: 0.58, color: '#6cf' },
  { name: 'peak height', x1: 0, y1: 0.35, x2: 1, y2: 0.35, color: '#fc6' },
  { name: 'peak position', x1: 0.19, y1: 0, x2: 0.19, y2: 1, color: '#fc6' },
  { name: 'lake top', x1: 0.26, y1: 0.83, x2: 0.8, y2: 0.83, color: '#6fc' },
  { name: 'lake bottom', x1: 0.26, y1: 0.95, x2: 0.8, y2: 0.95, color: '#6fc' },
  { name: 'milky way', x1: 0.42, y1: 0, x2: 0.56, y2: 0.55, color: '#c9f' },
];
