/**
 * Checks over the built site (run `npm run build` first; `npm run test:dist`): every page's head
 * metadata and the sitemap.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLACEHOLDER } from '../../src/content/schemas';
import { ogImage, ogKeys } from '../../src/layouts/og';

const DIST = 'dist';
const SITE = 'https://jacobcrossley.co.uk';

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return htmlFiles(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
}

const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** An attribute of the first tag matching `selector` (a regex on the tag's text). */
function attr(html: string, tag: RegExp, name: string): string | undefined {
  const t = tag.exec(html)?.[0];
  const v = t && new RegExp(`\\s${name}="([^"]*)"`).exec(t)?.[1];
  return v === undefined ? undefined : decode(v);
}

const meta = (html: string, key: string) =>
  attr(html, new RegExp(`<meta[^>]*(?:property|name)="${key}"[^>]*>`), 'content');

interface Page {
  file: string;
  title: string;
  description: string | undefined;
  canonical: string | undefined;
  noindex: boolean;
  html: string;
}

const pages: Page[] = existsSync(DIST)
  ? htmlFiles(DIST).map((file) => {
      const html = readFileSync(file, 'utf8');
      return {
        file: relative(DIST, file).replaceAll('\\', '/'),
        title: decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? ''),
        description: meta(html, 'description'),
        canonical: attr(html, /<link[^>]*rel="canonical"[^>]*>/, 'href'),
        noindex: /<meta[^>]*name="robots"[^>]*noindex/.test(html),
        html,
      };
    })
  : [];
const indexed = pages.filter((p) => !p.noindex && p.file !== '404.html');

describe('the built site', () => {
  it('has been built', () => {
    expect(existsSync(DIST), 'run npm run build first').toBe(true);
    expect(indexed.length).toBeGreaterThan(20);
  });

  it('gives every page a title, a description and a bare canonical URL', () => {
    for (const p of indexed) {
      expect(p.title, p.file).not.toBe('');
      expect(p.description, p.file).toBeTruthy();
      // The canonical is the page's own address with no trailing slash (/research/x.html is
      // /research/x); only the home page ends in "/".
      const path = '/' + p.file.replace(/(^|\/)?index\.html$/, '').replace(/\.html$/, '');
      expect(p.canonical, p.file).toBe(SITE + path);
    }
  });

  it('never repeats a title, a canonical URL or a real description', () => {
    const dupes = (xs: (string | undefined)[]) => xs.filter((x, i) => x !== undefined && xs.indexOf(x) !== i);
    expect(dupes(indexed.map((p) => p.title))).toEqual([]);
    expect(dupes(indexed.map((p) => p.canonical))).toEqual([]);
    expect(dupes(indexed.map((p) => p.description).filter((d) => d !== PLACEHOLDER))).toEqual([]);
  });

  it('gives every page exactly one h1', () => {
    for (const p of indexed) expect(p.html.match(/<h1[\s>]/g)?.length ?? 0, p.file).toBe(1);
  });

  it('never links inside the site with a trailing slash or .html', () => {
    for (const p of pages) {
      const hrefs = [...p.html.matchAll(/<a[^>]*\shref="(\/[^"#?]*)/g)].map((m) => m[1] ?? '');
      expect(hrefs.filter((h) => (h !== '/' && h.endsWith('/')) || h.endsWith('.html')), p.file).toEqual([]);
    }
  });

  it('names an item page "Item · Section · Jacob Crossley"', () => {
    const page = indexed.find((p) => p.file === 'research/multimodal-rag.html');
    expect(page?.title).toMatch(/^.+ · Academic\/Research Projects · Jacob Crossley$/);
  });

  it('lists the projects in their chosen order, then newest first', () => {
    const html = pages.find((p) => p.file === 'plain/projects.html')?.html ?? '';
    expect([...html.matchAll(/<article id="projects-([\w-]+)"/g)].map((m) => m[1])).toEqual([
      'invoice-product-code-resolver',
      'this-website',
      'learning-tool',
      'ai-vs-goldfish',
    ]);
  });

  it('gives each featured activity a page under its hobby, titled with it (BW-2)', () => {
    const activities = indexed.filter((p) => /^hobbies\/[^/]+\/[^/]+\.html$/.test(p.file));
    expect(activities.map((p) => p.file).sort()).toEqual([
      'hobbies/hiking/lake-district.html',
      'hobbies/hiking/mam-tor.html',
      'hobbies/hiking/moel-siabod-snowdon.html',
      'hobbies/running/london-20k.html',
    ]);
    expect(activities.find((p) => p.file.endsWith('mam-tor.html'))?.title).toBe('Mam Tor · Hiking · Jacob Crossley');
    // The finished route is in the page itself, so it shows without JavaScript; its raw points are not published.
    for (const p of activities) expect(p.html, p.file).toMatch(/<path d="M[\d.]+ [\d.]+L/);
    expect(readdirSync('dist/trails').filter((f) => !f.endsWith('.webp'))).toEqual([]);
    for (const p of activities) expect(meta(p.html, 'og:image'), p.file).toBe(SITE + ogImage('hobbies'));
  });

  it('gives every page an Open Graph card whose image exists', () => {
    const images = new Set<string>();
    for (const p of indexed) {
      expect(meta(p.html, 'og:title'), p.file).toBe(p.title);
      expect(meta(p.html, 'og:description'), p.file).toBe(p.description);
      expect(meta(p.html, 'og:url'), p.file).toBe(p.canonical);
      expect(meta(p.html, 'twitter:card'), p.file).toBe('summary_large_image');
      const image = meta(p.html, 'og:image');
      expect(image, p.file).toMatch(new RegExp(`^${SITE}/og/[\\w-]+\\.jpg$`));
      images.add(image!.slice(SITE.length));
    }
    for (const image of images) expect(existsSync(join(DIST, image)), image).toBe(true);
  });

  it('uses a section’s image on its items and the sky’s on /sky', () => {
    const image = (file: string) => meta(indexed.find((p) => p.file === file)?.html ?? '', 'og:image');
    expect(image('research/multimodal-rag.html')).toBe(SITE + ogImage('research'));
    expect(image('research.html')).toBe(SITE + ogImage('research'));
    expect(image('sky.html')).toBe(SITE + ogImage('sky'));
    expect(image('index.html')).toBe(SITE + ogImage('home'));
    expect(image('night.html')).toBe(SITE + ogImage('night'));
  });

  it('has an image for every section in the sky', () => {
    const shown = ogKeys.filter((k) => k === 'home' || k === 'night' || k === 'sky' || existsSync(join(DIST, `${k}.html`)));
    for (const k of shown) expect(existsSync(join('public', ogImage(k))), k).toBe(true);
  });

  it('describes Jacob as a Person on the home page and About', () => {
    for (const file of ['index.html', 'about.html']) {
      const html = indexed.find((p) => p.file === file)?.html ?? '';
      const ld = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(html)?.[1];
      expect(ld, file).toBeTruthy();
      const person = JSON.parse(ld!) as Record<string, unknown>;
      expect(person['@type']).toBe('Person');
      expect(person.name).toBe('Jacob Crossley');
      expect(JSON.stringify(person)).not.toContain(PLACEHOLDER);
    }
  });

  it('lists every indexed page in the sitemap, and nothing else', () => {
    const xml = readdirSync(DIST)
      .filter((f) => /^sitemap-\d+\.xml$/.test(f))
      .map((f) => readFileSync(join(DIST, f), 'utf8'))
      .join('');
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
    expect(urls).toContain(`${SITE}/plain`);
    expect(urls).toContain(`${SITE}/about`);
    expect(urls.some((u) => u?.includes('/lookdev'))).toBe(false);
    expect(urls).toEqual(indexed.map((p) => p.canonical).sort());
  });
});
