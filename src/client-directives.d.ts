// Types for the custom client directive registered in astro.config.mjs.
import 'astro';

declare module 'astro' {
  interface AstroClientDirectives {
    /** Hydrate on the first pointer, key, wheel or touch input (src/scene/interaction-directive.ts). */
    'client:interaction'?: boolean;
  }
}
