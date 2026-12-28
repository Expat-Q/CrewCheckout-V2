import { canUsePayments, unavailable } from '../../../service/deployment.mjs'
import { environment, health } from '../../../postgres/runtime.mjs'
import { statSync } from 'node:fs'
import { join } from 'node:path'

export const maxDuration = 120
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  if (!canUsePayments()) return unavailable()
  let ready = false
  try {
    const env = environment()
    if (env) {
      const status = await health(env)
      return Response.json(status, {
        status: status.ready ? 200 : 503,
        headers: { 'Cache-Control': 'no-store' },
      })
    }
    const root = join(process.cwd(), 'local')
    const pid = process.env.CREW_PILOT_PID
    if (pid && /^\d+$/.test(pid)) {
      const age = Date.now() - statSync(join(root, 'worker-' + pid)).mtimeMs
      ready =
        age >= -1000 &&
        age < 90000 &&
        statSync(join(root, 'crew.sqlite')).size > 0 &&
        statSync(join(root, 'crew.sqlite.order-key')).size === 32
    }
  } catch {
    // Storage or heartbeat unavailable.
  }
  return Response.json(
    { ready },
    {
      status: ready ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
