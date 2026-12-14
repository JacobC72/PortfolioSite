// Fails (exit 1) if any "[Placeholder]" remains in content or pages.
// Run before a production launch: npm run check:placeholders
// Not part of CI until the real-content pass in phase 7, because every entry is a placeholder today.
import { scan } from './placeholders.mjs';

// src/content/schemas.ts defines the token itself, so it is not scanned.
// src/explainers holds the stand-in explainer, which is itself a placeholder until phase 7.
const hits = scan(['src/content', 'src/pages', 'src/components', 'src/layouts', 'src/explainers']).filter(
  (h) => !h.file.replaceAll('\\', '/').endsWith('src/content/schemas.ts'),
);

if (hits.length === 0) {
  console.log('No placeholders remain.');
} else {
  for (const h of hits) console.log(`${h.file}:${h.line}  ${h.text}`);
  console.error(`\n${hits.length} placeholder(s) remain.`);
  process.exit(1);
}
