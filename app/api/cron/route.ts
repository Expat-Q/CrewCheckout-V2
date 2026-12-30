import { canUsePayments, unavailable } from '../../../service/deployment.mjs'
import { timingSafeEqual } from 'node:crypto'
import { environment, recover } from '../../../postgres/runtime.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request: Request) {
  if (!canUsePayments()) return unavailable()
  const headers = { 'Cache-Control': 'no-store' }
  const secret = process.env.CRON_SECRET
  const token = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from('Bearer ' + secret)
  if (
    !secret ||
    token.length !== expected.length ||
    !timingSafeEqual(token, expected)
  )
    return Response.json({ ok: false }, { status: 401, headers })
  try {
    const env = environment()
    if (env) {
      const report = await recover(env, true)
      const ok = !report.errors && !report.stale
      return Response.json(
        { ok, ...report },
        { status: ok ? 200 : 503, headers },
      )
    }
  } catch {
    // Never expose connection details or payment data.
  }
  return Response.json({ ok: false }, { status: 503, headers })
}
