import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { publicEnv } from './lib/env'
import { cookieOptions } from './lib/supabase/cookies'

function contentPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV === 'development'
  const supabase = new URL(publicEnv.supabaseUrl)
  const live = `${supabase.protocol === 'https:' ? 'wss' : 'ws'}://${supabase.host}`
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' data:",
    `connect-src 'self' ${supabase.origin} ${live}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

// Runs before every page: renews the session and sets the Content-Security-Policy.
export async function proxy(request: NextRequest) {
  const policy = contentPolicy(crypto.randomUUID())

  const respond = () => {
    const headers = new Headers(request.headers)
    headers.set('Content-Security-Policy', policy)
    const next = NextResponse.next({ request: { headers } })
    next.headers.set('Content-Security-Policy', policy)
    return next
  }
  let response = respond()

  const supabase = createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookieOptions: cookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, cacheHeaders) {
        for (const { name, value } of list) request.cookies.set(name, value)
        response = respond()
        for (const { name, value, options } of list) response.cookies.set(name, value, options)
        for (const [name, value] of Object.entries(cacheHeaders)) response.headers.set(name, value)
      },
    },
  })
  await supabase.auth.getClaims()

  return response
}

export const config = {
  matcher: ['/((?!api/|_next/static|_next/image|.*\\.(?:svg|ico|png|jpg|txt)$).*)'],
}
