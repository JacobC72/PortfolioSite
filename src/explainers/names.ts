/**
 * The explainers an MDX page can place with `<Explainer name="…" />` (PG-2). Adding one: write the
 * React component in this folder, add its name here, and add one line to ExplainerLive.astro
 * (Astro must see each hydrated component's import, so they can't be looked up from a map).
 */
export const explainerNames = ['placeholder'] as const;
export type ExplainerName = (typeof explainerNames)[number];

/** Fails the build on a name with no explainer, so a typo never ships. */
export function checkExplainer(name: string): ExplainerName {
  if (!(explainerNames as readonly string[]).includes(name)) {
    throw new Error(`Unknown explainer "${name}". Known: ${explainerNames.join(', ')} (src/explainers/names.ts).`);
  }
  return name as ExplainerName;
}
