import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { parse as parseYaml } from 'yaml';
import {
  aboutSchema,
  activitySchema,
  constellationSchema,
  hobbySchema,
  hobbyStatsSchema,
  learningSchema,
  pathSchema,
  projectSchema,
  researchSchema,
  siteSchema,
  writingSchema,
} from './content/schemas';

const mdx = (dir: string) => glob({ pattern: '**/*.mdx', base: `./src/content/${dir}` });

export const collections = {
  research: defineCollection({ loader: mdx('research'), schema: researchSchema }),
  projects: defineCollection({ loader: mdx('projects'), schema: projectSchema }),
  hobbies: defineCollection({ loader: mdx('hobbies'), schema: hobbySchema }),
  learning: defineCollection({ loader: mdx('learning'), schema: learningSchema }),
  activities: defineCollection({ loader: mdx('activities'), schema: activitySchema }),
  writing: defineCollection({ loader: mdx('writing'), schema: writingSchema }),
  // One entry, id "about": the About page's bio (/about).
  about: defineCollection({ loader: mdx('about'), schema: aboutSchema }),
  path: defineCollection({
    loader: glob({ pattern: '**/*.yaml', base: './src/content/path' }),
    schema: pathSchema,
  }),
  // site.yaml is a single object; expose it as one entry with id "site".
  site: defineCollection({
    loader: file('src/content/site.yaml', { parser: (text) => ({ site: parseYaml(text) }) }),
    schema: siteSchema,
  }),
  // hobby-stats.json likewise: one entry, id "stats" (written by npm run data:hobbies).
  hobbyStats: defineCollection({
    loader: file('src/content/hobby-stats.json', { parser: (text) => ({ stats: JSON.parse(text) as Record<string, unknown> }) }),
    schema: hobbyStatsSchema,
  }),
  // sky.yaml maps constellation id -> constellation.
  sky: defineCollection({ loader: file('src/content/sky.yaml'), schema: constellationSchema }),
};
