// Validates the real content files against the schemas, plus cross-file rules
// that a single schema cannot express.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  aboutSchema,
  activitySchema,
  constellationIds,
  constellationSchema,
  hobbySchema,
  hobbyStatsSchema,
  learningSchema,
  pathSchema,
  projectSchema,
  researchSchema,
  siteSchema,
  writingSchema,
} from '../src/content/schemas';

const CONTENT = join(import.meta.dirname, '..', 'src', 'content');

function frontMatter(file: string): unknown {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(file, 'utf8'));
  if (!match) throw new Error(`${file} has no front matter`);
  return parse(match[1] ?? '');
}

function files(dir: string, ext: string): string[] {
  return readdirSync(join(CONTENT, dir))
    .filter((f) => f.endsWith(ext))
    .map((f) => join(CONTENT, dir, f));
}

const starCollections = [
  ['research', researchSchema],
  ['projects', projectSchema],
  ['hobbies', hobbySchema],
  ['learning', learningSchema],
  ['activities', activitySchema],
  ['writing', writingSchema],
  ['about', aboutSchema],
] as const;

const sky = parse(readFileSync(join(CONTENT, 'sky.yaml'), 'utf8')) as Record<string, unknown>;

describe('content files', () => {
  for (const [dir, schema] of starCollections) {
    for (const file of files(dir, '.mdx')) {
      it(`${dir}/${file.split(/[\\/]/).pop()} matches its schema`, () => {
        const result = schema.safeParse(frontMatter(file));
        expect(result.error?.issues ?? []).toEqual([]);
      });
    }
  }

  for (const file of files('path', '.yaml')) {
    it(`path/${file.split(/[\\/]/).pop()} matches its schema`, () => {
      const result = pathSchema.safeParse(parse(readFileSync(file, 'utf8')));
      expect(result.error?.issues ?? []).toEqual([]);
    });
  }

  it('site.yaml matches its schema', () => {
    const result = siteSchema.safeParse(parse(readFileSync(join(CONTENT, 'site.yaml'), 'utf8')));
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it('sky.yaml defines every constellation, each valid', () => {
    for (const id of constellationIds) {
      expect(sky, `missing constellation ${id}`).toHaveProperty(id);
      expect(constellationSchema.safeParse(sky[id]).success).toBe(true);
    }
  });

  it('every activity belongs to an existing hobby', () => {
    const hobbies = files('hobbies', '.mdx').map((f) => f.split(/[\\/]/).pop()?.replace(/\.mdx$/, ''));
    for (const file of files('activities', '.mdx')) {
      const { hobby } = frontMatter(file) as { hobby: string };
      expect(hobbies, `${file} names hobby "${hobby}"`).toContain(hobby);
    }
  });

  it('every activity has a published trail, and no figure beyond its hobby\'s totals (BW-1)', () => {
    const stats = hobbyStatsSchema.parse(JSON.parse(readFileSync(join(CONTENT, 'hobby-stats.json'), 'utf8')));
    for (const file of files('activities', '.mdx')) {
      const a = activitySchema.parse(frontMatter(file));
      expect(existsSync(join(CONTENT, '..', 'trails', 'routes', `${a.trail}.json`)), `${file}: trail "${a.trail}"`).toBe(true);
      for (const time of ['day', 'night']) {
        expect(existsSync(join(CONTENT, '..', '..', 'public', 'trails', `${a.trail}-${time}.webp`)), `${a.trail}-${time}.webp (npm run data:maps)`).toBe(true);
      }
      const year = stats.years[a.date.slice(0, 4)]?.[a.hobby];
      expect(year, `${file}: no ${a.hobby} in ${a.date}`).toBeDefined();
      expect(a.stats.distanceKm ?? 0, file).toBeLessThanOrEqual(year?.longestKm ?? 0);
      expect(a.stats.elevationM ?? 0, file).toBeLessThanOrEqual(year?.climbM ?? 0);
    }
  });

  it('every hobby with figures exists and has a word for what it counts', () => {
    const stats = hobbyStatsSchema.parse(JSON.parse(readFileSync(join(CONTENT, 'hobby-stats.json'), 'utf8')));
    const site = siteSchema.parse(parse(readFileSync(join(CONTENT, 'site.yaml'), 'utf8')));
    expect(Object.keys(stats.hobbies).sort()).toEqual(['cycling', 'hiking', 'running', 'swimming']);
    for (const id of Object.keys(stats.hobbies)) {
      expect(existsSync(join(CONTENT, 'hobbies', `${id}.mdx`)), id).toBe(true);
      expect(site.hobbies.count, id).toHaveProperty(id);
    }
  });

  it('the five hobbies are the Hobbies stars', () => {
    const titles = files('hobbies', '.mdx').map((f) => (frontMatter(f) as { title: string }).title);
    expect(titles.sort()).toEqual(['Cycling', 'Hiking', 'Running', 'Spanish', 'Swimming']);
  });

  it('research has exactly one brightest star (the dissertation)', () => {
    const brightest = files('research', '.mdx').filter(
      (f) => (frontMatter(f) as { magnitude: number }).magnitude === 1,
    );
    expect(brightest.map((f) => f.split(/[\\/]/).pop())).toEqual(['multimodal-rag.mdx']);
  });
});

/**
 * PG-1: research and build pages follow one section order. A page may leave sections out
 * or add others, such as the site's Credits, but finished research has all three. An explainer sits after "The problem" and before the approach.
 */
describe('page templates (PG-1, PG-2)', () => {
  const templates = {
    research: ['The problem', 'Approach and key findings', "What I'd do next"],
    projects: ['The problem and who it is for', 'What I built', 'How it works', 'Results', "What I learned and what's next"],
  } as const;

  /** The `##` headings and explainers of an MDX body, in order (front matter skipped). */
  function outline(file: string): string[] {
    const body = readFileSync(file, 'utf8').replace(/^---[\s\S]*?\n---/, '');
    return [...body.matchAll(/^(?:## (.+?)\s*$|<Explainer\b)/gm)].map((m) => m[1] ?? '<Explainer>');
  }

  /** True if `want` appears in `have` in order (other items may come between or after). */
  const inOrder = (have: string[], want: readonly string[]) => {
    let i = 0;
    for (const h of have) if (h === want[i]) i++;
    return i === want.length;
  };

  for (const [dir, want] of Object.entries(templates)) {
    for (const file of files(dir, '.mdx')) {
      const name = `${dir}/${file.split(/[\\/]/).pop()}`;
      it(`${name} has its template's sections in order`, () => {
        const have = outline(file).filter((h) => h !== '<Explainer>');
        const finished = dir === 'research' && (frontMatter(file) as { status: string }).status === 'shipped';
        const expected = finished ? want : want.filter((h) => have.includes(h));
        expect(inOrder(have, expected), `${name}: ${have.join(' → ')}`).toBe(true);
      });
    }
  }

  for (const file of files('research', '.mdx')) {
    const name = `research/${file.split(/[\\/]/).pop()}`;
    it(`${name} places any explainer between the problem and the approach`, () => {
      const have = outline(file);
      const at = have.indexOf('<Explainer>');
      if (at === -1) return;
      expect(have.slice(0, at)).toContain('The problem');
      expect(have.slice(at)).toContain('Approach and key findings');
    });
  }

  it('the helper catches a section out of order', () => {
    expect(inOrder(['What I built', 'The problem and who it is for'], ['The problem and who it is for', 'What I built'])).toBe(false);
    expect(inOrder(['The problem', 'Approach and key findings', "What I'd do next", 'Extra'], templates.research)).toBe(true);
  });
});
