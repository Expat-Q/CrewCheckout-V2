import {serverIntent} from '../service/integration-http.mjs'
import { accountLimits, limits } from '../service/gateway.mjs'
import { transact, sweep } from './coordinator.mjs'
export { transact, sweep }
import { pilotLimits } from '../service/pilot-limits.mjs'
import { GET as walletAssets } from '../app/api/wallet-assets/route.ts'
import { GET as quote } from '../app/api/quote/route.ts'
import { POST as walletSetup } from '../app/api/setup/route.ts'
import { POST as readiness } from '../app/api/readiness/route.ts'
import { sql, now, checkKey, budget as sharedBudget } from './storage.mjs'
import html from 'crew:html'
import sdk from 'crew:sdkmjs'
import types from 'crew:sdkd.mts'
const permit = pilotLimits(limits, Date.now, accountLimits)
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
// Opt-in aggregate counters only. Never send checkout data or identifiers.
function count(env, event, seconds = 0) {
  try {
    env.CREW_COUNTS?.writeDataPoint({ blobs: [event], doubles: [1, seconds] })
  } catch {}
}
async function respond(req, env) {
  const url = new URL(req.url)
  if (req.headers.get('x-crew-network') === 'mainnet' || url.searchParams.get('network') === 'mainnet')
    return json({error: 'Mainnet payments are disabled.'}, 403)
  if (url.pathname === '/api/wallet-assets' && req.method === 'GET') {
    if (!(await sharedBudget(env.DB, 'wallet-assets', 120)))
      return json({error:'Try again in a minute.'},429)
    return walletAssets(req)
  }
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
    if (!(await sharedBudget(env.DB, 'setup', 30)))
      return json({ error: 'Try again in a minute.' }, 429)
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
  const server=url.pathname==='/api/v1/checkout'
  if ((server||url.pathname === '/api/crew') && req.method === 'POST') {
    const origin = server?url.origin:req.headers.get('origin')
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
    if(server)intent=serverIntent(req,intent)
    else if(['sdkCreate','sdkStatus'].includes(intent?.action))return json({error:'Use the server SDK.'},403)
    if(server&&!intent)return json({error:'Check your Testnet key and server request fields.'},401)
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
      server?'':req.headers.get('cookie') || '',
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
  if(req.method==='GET'&&['/sdk/crewcheckout.mjs','/sdk/crewcheckout.d.mts'].includes(url.pathname))
    return new Response(url.pathname.endsWith('.mjs')?sdk:types,{headers:{'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'}})
  if (['/','/sandbox','/developers'].includes(url.pathname) && req.method === 'GET')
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
    if (
      env.CREW_ENVIRONMENT !== undefined &&
      env.CREW_ENVIRONMENT !== 'sandbox'
    )
      return
    await sweep(env)
  },
  async fetch(req, env, ctx) {
    if (
      env.CREW_ENVIRONMENT !== undefined &&
      env.CREW_ENVIRONMENT !== 'sandbox'
    )
      return json({ error: 'Payments disabled' }, 503)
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
        e.httpStatus === 429 ? { 'Retry-After': '60' } : {},
      )
    }
  },
}
