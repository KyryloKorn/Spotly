/** Accepts only addresses inside this site, so a link cannot send people elsewhere after sign-in. */
export function safePath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/'
  const base = 'http://spotly.invalid'
  try {
    const url = new URL(value, base)
    return url.origin === base ? url.pathname + url.search : '/'
  } catch {
    return '/'
  }
}
