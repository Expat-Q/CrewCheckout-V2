import { createStore } from '../service/store.mjs'
import { createGateway, limits } from '../service/gateway.mjs'
import * as stellar from '../service/stellar.mjs'
import { pilotLimits } from '../service/pilot-limits.mjs'
import { GET as quote } from '../app/api/quote/route.ts'
import { POST as walletSetup } from '../app/api/setup/route.ts'
import { POST as readiness } from '../app/api/readiness/route.ts'
import {
  sql,
  now,
  checkKey,
  readOrders,
  snapshot,
  credentials,
  budget as sharedBudget,
} from './storage.mjs'
import html from 'crew:html'
const permit = pilotLimits(limits)
function json(body, status = 200, extra = {}) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, private',
      'Referrer-Policy': 'no-referrer',
      ...extra,
    },
  })
}
export async function transact(env, data, origin, cookie) {
  const db = env.DB
  await checkKey(env)
  const auth = await credentials(db, cookie, data.proof)
  for (let pass = 0; ; pass++) {
    const state = snapshot(await readOrders(db, data))
    const sessions = new Map(auth.sessions),
      pending = new Map(auth.pending)
    let submitted = false,
      failure
    const provider = {
      ...stellar,
      async submit(envelope) {
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        submitted = true
        return stellar.submit(envelope)
      },
      async reconcile(o) {
        // Save the poll lease before asking Horizon for a result.
        if (failure) throw failure
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        return stellar.reconcile(o)
      },
    }
    const store = createStore(provider, {
      key: env.CREW_ORDER_KEY,
      data: state.data,
    })
    const run = createGateway(store, Date.now, sessions, pending)
    let result, error
    try {
      result = await run(data, origin, cookie)
    } catch (e) {
      error = e
    }
    try {
      if (failure) throw failure
      await state.flush(db)
    } catch (e) {
      if (
        e.conflict &&
        !submitted &&
        pass < 2 &&
        ['issue', 'join', 'get', 'history', 'sign'].includes(data.action)
      )
        continue
      throw e
    }
    if (error) throw error
    await auth.save(sessions, pending)
    return result
  }
}

export async function sweep(env) {
  const db = env.DB
  await checkKey(env)
  await sql(db, 'DELETE FROM crew_auth WHERE expiry<=?', Date.now()).run()
  await sql(
    db,
    'DELETE FROM crew_budget WHERE minute<?',
    Math.floor(now() / 60),
  ).run()
  const rows = (
    await sql(
      db,
      'SELECT version,payload FROM crew_order WHERE due<=? ORDER BY due LIMIT 12',
      now(),
    ).all()
  ).results
  let errors = 0
  for (const row of rows) {
    const state = snapshot([row])
    let failure
    const provider = {
      ...stellar,
      async reconcile(o) {
        try {
          await state.flush(db)
        } catch (e) {
          failure = e
          throw e
        }
        return stellar.reconcile(o)
      },
    }
    try {
      const store = createStore(provider, {
        key: env.CREW_ORDER_KEY,
        data: state.data,
      })
      const report = await store.sweep()
      if (failure) throw failure
      errors += report.errors
      await state.flush(db)
    } catch (e) {
      if (!e.conflict) errors++
    }
  }
  await sql(
    db,
    'UPDATE crew_meta SET swept=?,errors=? WHERE id=1',
    now(),
    errors,
  ).run()
  const { stale } = await sql(
    db,
    'SELECT count(*) stale FROM crew_order WHERE stale<=?',
    now(),
  ).first()
  if (stale || errors)
    console.error('Settlement requires review', { errors, stale })
  return { examined: rows.length, errors, stale }
}
// Opt-in aggregate counters only. Never send checkout data or identifiers.
function count(env, event, seconds = 0) {
  try {
    env.CREW_COUNTS?.writeDataPoint({ blobs: [event], doubles: [1, seconds] })
  } catch {}
}
async function respond(req, env) {
  const url = new URL(req.url)
  if (url.pathname === '/api/health') {
    const initialized = await checkKey(env)
    const { swept, errors } = await env.DB.prepare(
      'SELECT swept,errors FROM crew_meta WHERE id=1',
    ).first()
    const { stale } = await sql(
      env.DB,
      'SELECT count(*) stale FROM crew_order WHERE stale<=?',
      now(),
    ).first()
    const ready = !!swept && now() - swept <= 180 && !errors && !stale
    return json(
      {
        ready,
        storage: 'D1',
        network: 'Stellar testnet',
        initialized,
        build: '__CREW_RELEASE_HASH__',
        lastSweep: swept,
        recoveryMode:
          env.CREW_VISIT_SWEEP === '1' ? 'visit-assisted' : 'scheduled',
        errors,
        stale,
      },
      ready ? 200 : 503,
    )
  }
  if (url.pathname === '/api/setup' && req.method === 'POST') {
    if (!(await sharedBudget(env.DB, 'setup', 30)))return json({error:'Try again in a minute.'},429)
    return walletSetup(req)
  }
  if (url.pathname === '/api/readiness' && req.method === 'POST') {
    if (!(await sharedBudget(env.DB, 'readiness', 120)))
      return json({ error: 'Try again in a minute.' }, 429)
    const result = await readiness(req)
    count(env, result.ok ? 'wallet_ready' : 'wallet_check_failed')
    return result
  }
  if (url.pathname === '/api/quote' && req.method === 'GET') {
    if (!(await sharedBudget(env.DB, 'quote', 120)))
      return json({ error: 'Try again in a minute.' }, 429)
    return quote(req)
  }
  if (url.pathname === '/api/crew' && req.method === 'POST') {
    const origin = req.headers.get('origin')
    if (
      !origin ||
      origin !== url.origin ||
      !req.headers.get('content-type')?.startsWith('application/json')
    )
      return json({ error: 'Open the original checkout link.' }, 403)
    if (Number(req.headers.get('content-length')) > 16384)
      return json({ error: 'Request too large.' }, 413)
    const raw = await req.text()
    if (raw.length > 16384) return json({ error: 'Request too large.' }, 413)
    let intent
    try {
      intent = JSON.parse(raw)
    } catch {}
    if (
      typeof intent?.action !== 'string' ||
      !Object.hasOwn(limits, intent.action)
    )
      return json({ error: 'Invalid request.' }, 400)
    const budget = permit(intent.action, req)
    if (
      !budget.allowed ||
      !(await sharedBudget(env.DB, intent.action, limits[intent.action]))
    )
      return json({ error: 'Please wait before trying again.' }, 429, {
        'Retry-After': '60',
      })
    const result = await transact(
      env,
      intent,
      origin,
      req.headers.get('cookie') || '',
    )
    if (
      ['issue', 'allocate', 'join', 'start', 'sign', 'deliver'].includes(
        intent.action,
      )
    ) {
      const seconds =
        intent.action === 'sign' && result.body?.maxTime
          ? Math.max(0, result.body.maxTime - now())
          : 0
      count(env, intent.action, seconds)
    }
    const answer = json(result.body)
    if (result.cookie) answer.headers.append('Set-Cookie', result.cookie)
    if (budget.cookie) answer.headers.append('Set-Cookie', budget.cookie)
    return answer
  }
  if (url.pathname === '/' && req.method === 'GET')
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  return new Response('Not found', { status: 404 })
}
export default {
  async scheduled(event, env) {
    await sweep(env)
  },
  async fetch(req, env, ctx) {
    try {
      // Sites has no cron binding. Also process due work on private visits.
      // lastSweep reports an actual sweep, whether visit or cron triggered.
      if (
        env.CREW_VISIT_SWEEP === '1' &&
        req.method === 'GET' &&
        ['/', '/api/health'].includes(new URL(req.url).pathname)
      ) {
        const { swept } =
          (await env.DB.prepare(
            'SELECT swept FROM crew_meta WHERE id=1',
          ).first()) || {}
        if (!swept || now() - swept >= 60) {
          const work = sweep(env)
          if (ctx?.waitUntil && new URL(req.url).pathname === '/')
            ctx.waitUntil(work)
          else await work
        }
      }
      return await respond(req, env)
    } catch (e) {
      if (!e.publicMessage) console.error('Checkout unavailable', e.name)
      return json(
        {
          error:
            e.publicMessage ||
            'Unable to check status. Keep the original link and retry.',
        },
        e.httpStatus || 503,
      )
    }
  },
}
