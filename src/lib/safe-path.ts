/** Accepts only addresses inside this site, so a link cannot send people elsewhere after sign-in. */
export function safePath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/'
  const base = 'http://spotly.invalid'
  try {
    const url = new URL(value, base)
    const path = url.pathname + url.search
    // Checked again, because /.//evil.com becomes //evil.com only after it was read.
    return url.origin === base && !path.startsWith('//') ? path : '/'
  } catch {
    return '/'
  }
}
