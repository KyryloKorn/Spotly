/** The session travels only over HTTPS, except on a computer where the site runs without it. */
export function cookieOptions(): { secure: boolean } {
  const address = typeof window === 'undefined' ? process.env.SITE_URL : window.location.protocol
  return { secure: !address?.startsWith('http:') }
}
