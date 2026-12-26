import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'

// The cron route authenticates its own Bearer token. Keep the pilot private
// even on production domains that have no platform deployment protection.
export function proxy(req: NextRequest) {
  if (req.nextUrl.pathname === '/api/cron') return NextResponse.next()
  const password = process.env.CREW_PILOT_PASSWORD
  if (!process.env.VERCEL && !process.env.DATABASE_URL && !password)
    return NextResponse.next()
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
  }
  if (!password || !/^[!-~]{20,128}$/.test(password))
    return new Response('Private pilot needs configuration.', {
      status: 503,
      headers,
    })
  const expected = Buffer.from(
    'Basic ' + Buffer.from('crew:' + password).toString('base64'),
  )
  const actual = Buffer.from(req.headers.get('authorization') || '')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
    return new Response('Sign in to the private CrewCheckout pilot.', {
      status: 401,
      headers: {
        ...headers,
        'WWW-Authenticate': 'Basic realm="CrewCheckout Testnet"',
      },
    })
  const requestHeaders = new Headers(req.headers)
  requestHeaders.delete('authorization')
  const res = NextResponse.next({ request: { headers: requestHeaders } })
  for (const [name, value] of Object.entries(headers))
    res.headers.set(name, value)
  return res
}
