/**
 * schema.org `Person` for the home page and About: who the site
 * is about, for search engines. Only facts already on the site: the name, the address, the email,
 * LinkedIn and GitHub once they are real (`sameAs`), and the skills tagged on the work.
 */
import type { Site } from '../content/schemas';
import { PLACEHOLDER } from '../content/schemas';
import { loadItems } from '../sky/content';

export async function personLd(site: Site): Promise<Record<string, unknown>> {
  const items = await loadItems();
  const tags = items.flatMap((i) => (i.collection === 'path' ? [] : i.entry.data.tags));
  const knowsAbout = [...new Set(tags)].filter((t) => t !== PLACEHOLDER).sort();
  const sameAs = [site.links.linkedin, site.links.github].filter((l) => l !== '' && l !== PLACEHOLDER);
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: site.name,
    url: site.url,
    email: `mailto:${site.links.email}`,
    ...(sameAs.length && { sameAs }),
    ...(knowsAbout.length && { knowsAbout }),
  };
}
