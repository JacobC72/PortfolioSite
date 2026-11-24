/**
 * Returns the canonical URL for a request (https, no www), or null when the request
 * is already canonical. Path and query are kept.
 */
export function canonicalRedirect(url: URL): string | null {
  const target = new URL(url);
  target.protocol = 'https:';
  if (target.hostname.startsWith('www.')) target.hostname = target.hostname.slice('www.'.length);
  const result = target.toString();
  return result === url.toString() ? null : result;
}
