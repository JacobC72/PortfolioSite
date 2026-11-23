import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findInText, scan } from '../scripts/placeholders.mjs';

describe('placeholder scanner', () => {
  it('finds the token with its line number', () => {
    expect(findInText('title: Real\nsummary: "[Placeholder]"\n')).toEqual([
      { line: 2, text: 'summary: "[Placeholder]"' },
    ]);
  });

  it('ignores lookalikes', () => {
    expect(findInText('placeholder\n[placeholder]\n[Placeholders]')).toEqual([]);
  });

  it('scans nested files and skips missing roots', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ph-'));
    mkdirSync(join(dir, 'content', 'research'), { recursive: true });
    writeFileSync(join(dir, 'content', 'research', 'a.mdx'), 'ok\n[Placeholder]\n');
    writeFileSync(join(dir, 'content', 'image.png'), '[Placeholder]');
    const hits = scan(['content', 'missing'], dir);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ line: 2 });
  });
});
