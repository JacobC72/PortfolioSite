// Finds visible "[Placeholder]" tokens in content and page source.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const TOKEN = '[Placeholder]';
const SCANNED = /\.(mdx?|ya?ml|astro|tsx?|jsx?)$/;

/** Returns { line, text } for each line of `source` that contains the token. */
export function findInText(source) {
  return source
    .split(/\r?\n/)
    .map((text, i) => ({ line: i + 1, text: text.trim() }))
    .filter(({ text }) => text.includes(TOKEN));
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (SCANNED.test(name)) yield full;
  }
}

/** Scans every source file under `roots`; returns { file, line, text } hits. */
export function scan(roots, cwd = process.cwd()) {
  const hits = [];
  for (const root of roots) {
    if (!existsSync(join(cwd, root))) continue;
    for (const file of walk(join(cwd, root))) {
      for (const hit of findInText(readFileSync(file, 'utf8'))) {
        hits.push({ file: relative(cwd, file), ...hit });
      }
    }
  }
  return hits;
}
