import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { siteSchema } from '../src/content/schemas';
import { stepsOf, valueAt } from '../src/explainers/kept';

const { methods } = siteSchema.parse(parse(readFileSync('src/content/site.yaml', 'utf8'))).explainers.compression;

describe('the compression explainer (PG-2)', () => {
  it('offers every size any method was tested at, in order', () => {
    expect(stepsOf(methods)).toEqual([2, 4, 8, 16]);
  });

  it('gives whole per cents, and nothing where a method was not tested', () => {
    const [averaging, precision] = methods;
    expect(valueAt(averaging!, 8)).toBe(92);
    expect(valueAt(precision!, 4)).toBeUndefined();
  });
});
