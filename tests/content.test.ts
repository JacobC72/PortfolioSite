// Validates the real content files against the schemas, plus cross-file rules
// that a single schema cannot express.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  activitySchema,
  constellationIds,
  constellationSchema,
  hobbySchema,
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
