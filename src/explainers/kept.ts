/** The compression explainer's numbers, apart from its component so that they can be tested. */
import type { Site } from '../content/schemas';

type Method = Site['explainers']['compression']['methods'][number];

/** Every size tested by any method, smallest saving first. */
export const stepsOf = (methods: readonly Method[]): number[] =>
  [...new Set(methods.flatMap((m) => m.kept.map((k) => k.times)))].sort((a, b) => a - b);

/** The share of search quality a method keeps at one size, in whole per cent; undefined if it wasn't tested there. */
export function valueAt(method: Method, times: number): number | undefined {
  const kept = method.kept.find((k) => k.times === times)?.percent;
  return kept === undefined ? undefined : Math.round(kept);
}
