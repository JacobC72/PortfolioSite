/** Returns the apex URL for a www request, or null when no redirect is needed. */
export function wwwToApex(url: URL): string | null {
  if (!url.hostname.startsWith('www.')) return null;
  const target = new URL(url);
  target.hostname = url.hostname.slice('www.'.length);
  return target.toString();
}
