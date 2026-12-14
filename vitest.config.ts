import { defineConfig } from 'vitest/config';

// Two projects: `unit` (schemas, content, pure modules; `npm test`, before the build) and `dist`
// (checks over the built site; `npm run test:dist`, after `npm run build`).
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/*.test.ts'] } },
      // Not tests/dist: .gitignore ignores every folder named dist.
      { test: { name: 'dist', include: ['tests/built/*.test.ts'] } },
    ],
  },
});
