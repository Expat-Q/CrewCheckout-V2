import {
  canUseMainnet,
  canUsePayments,
  canUseTestnet,
} from '../service/deployment.mjs'
import { runWithNetworkMode } from '../service/network.mjs'
import { database } from './database.mjs'
import { budget, checkKey, now, sql } from '../edge/storage.mjs'
import { transact, sweep } from '../edge/coordinator.mjs'
import { limits } from '../service/gateway.mjs'

// Reuse the connection pool across requests to a warm function.
const shared = Symbol.for('crew.postgres.pool')
export function environment() {
  if (!canUsePayments()) throw Error('Checkout storage is disabled')
  const { DATABASE_URL, CREW_ORDER_KEY, CREW_VISIT_SWEEP, VERCEL } = process.env
  if (!DATABASE_URL && !VERCEL) return null
  if (!DATABASE_URL || !/^[a-f0-9]{64}$/.test(CREW_ORDER_KEY ?? ''))
    throw Error('Checkout storage not configured')
  const previous = globalThis[shared]
  if (previous?.endpoint !== DATABASE_URL) {
    globalThis[shared] = { endpoint: DATABASE_URL, db: database(DATABASE_URL) }
    previous?.db.close().catch(() => {})
  }
  return {
    DB: globalThis[shared].db,
    CREW_ORDER_KEY,
    visit: (CREW_VISIT_SWEEP ?? (VERCEL ? '1' : '0')) === '1',
  }
}

export async function checkout(env, data, origin, cookie) {
  if (!(await budget(env.DB, data.action, limits[data.action])))
    throw Object.assign(Error('Rate limit'), {
      publicMessage: 'Too many requests. Try again in a minute.',
      httpStatus: 429,
    })
  return transact(env, data, origin, cookie)
}

// Reserve time for a final in-flight Horizon lookup and durable write.
export async function recover(env, scheduled = false) {
  const deadline = Date.now() + 20000
  const useTestnet = canUseTestnet()
  const useMainnet = canUseMainnet()
  if (useTestnet && useMainnet) {
    const mid = Date.now() + 10000
    const a = await runWithNetworkMode('testnet', () => sweep(env, mid))
    const b = await runWithNetworkMode('mainnet', () => sweep(env, deadline))
    return {
      examined: a.examined + b.examined,
      errors: a.errors + b.errors,
      stale: Math.max(a.stale, b.stale),
    }
  }
  const mode = useMainnet ? 'mainnet' : 'testnet'
  return runWithNetworkMode(mode, async () => {
    const report = await sweep(env, deadline)
    // Scheduled calls can drain up to four pages. Visits stay cheap. Leases
    // and optimistic revisions are shared by both paths and browser polls.
    let batch = report
    for (
      let page = 1;
      scheduled &&
      page < 4 &&
      batch.examined === 25 &&
      !report.errors &&
      Date.now() < deadline;
      page++
    ) {
      batch = await sweep(env, deadline)
      report.examined += batch.examined
      report.errors += batch.errors
      report.stale = batch.stale
    }
    return report
  })
}

export async function visitSweep(env) {
  // Coordinate concurrent visits across serverless instances.
  if (env.visit && (await budget(env.DB, 'visit', 1))) await recover(env)
}

export async function health(env) {
  const initialized = await checkKey(env)
  await visitSweep(env)
  const { swept, errors } = await env.DB.prepare(
    'SELECT swept,errors FROM crew_meta WHERE id=1',
  ).first()
  const { stale } = await sql(
    env.DB,
    'SELECT count(*) stale FROM crew_order WHERE stale<=?',
    now(),
  ).first()
  return {
    ready: !!swept && now() - swept <= 180 && !errors && !stale,
    storage: 'PostgreSQL',
    network:
      canUseMainnet() && canUseTestnet()
        ? 'Stellar Mainnet & Testnet'
        : canUseMainnet()
          ? 'Stellar Mainnet'
          : 'Stellar Testnet',
    initialized,
    lastSweep: swept,
    recoveryMode: env.visit ? 'visit-assisted' : 'scheduled',
    errors,
    stale,
  }
}
