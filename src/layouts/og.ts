/**
 * Share images (Open Graph), made by `npm run data:og` into public/og/<key>.jpg. A plain card with the
 * portrait stands for the opening page, About and the plain view; the scene for /night and /sky; each
 * section's constellation for its page and every item in it. Each has my name, and a section its
 * own, inside the centre square: WhatsApp crops to it.
 */
import { constellationIds, type ConstellationId } from '../content/schemas';

export type OgKey = 'home' | 'night' | 'sky' | ConstellationId;

export const ogKeys: readonly OgKey[] = ['home', 'night', 'sky', ...constellationIds];

/** The size every platform's large card expects (1.91:1). */
export const OG_SIZE = { width: 1200, height: 630 } as const;

export const ogImage = (key: OgKey) => `/og/${key}.jpg`;
