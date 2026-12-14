/**
 * Share images (Open Graph): stills of the scene, one per view, made by `npm run data:og` into
 * public/og/<key>.jpg. The ground stands for the home page, About and the plain view; the sky for
 * /sky; each section's constellation for its page and every item in it. No text in the images:
 * the card around them carries the title.
 */
import { constellationIds, type ConstellationId } from '../content/schemas';

export type OgKey = 'home' | 'sky' | ConstellationId;

export const ogKeys: readonly OgKey[] = ['home', 'sky', ...constellationIds];

/** The size every platform's large card expects (1.91:1). */
export const OG_SIZE = { width: 1200, height: 630 } as const;

export const ogImage = (key: OgKey) => `/og/${key}.jpg`;
