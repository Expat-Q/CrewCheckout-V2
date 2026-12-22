import { statSync } from 'node:fs'
import { join } from 'node:path'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Only the supervised deployment has a readiness signal. Do not query a
// payment provider on every health check or expose operational details.
export function GET() {
  let ready = false
  try {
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
    // Missing volume or heartbeat.
  }
  return Response.json(
    { ready },
    {
      status: ready ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
