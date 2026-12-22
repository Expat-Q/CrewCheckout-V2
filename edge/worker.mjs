import { createStore } from '../service/store.mjs'
import { createGateway, limits } from '../service/gateway.mjs'
import * as stellar from '../service/stellar.mjs'
import { pilotLimits } from '../service/pilot-limits.mjs'
import { GET as quote } from '../app/api/quote/route.ts'
import { randomBytes } from './crypto.mjs'
import html from 'crew:html'
const permit = pilotLimits(limits)
const conflict = () =>
  Object.assign(Error('Conflict'), {
    publicMessage: 'The group changed. Refresh and review the latest order.',
    httpStatus: 409,
  })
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
export async function transact(db, data, origin, cookie) {
  const row = await db
    .prepare('SELECT version, payload FROM checkout WHERE id=1')
    .first()
  const state = row
    ? JSON.parse(row.payload)
    : {
        key: randomBytes(32).toString('hex'),
        data: {},
        sessions: [],
        pending: [],
      }
  let version = row?.version || 0,
    last = row?.payload,
    aborted = false
  const sessions = new Map(state.sessions),
    pending = new Map(state.pending)
  async function flush() {
    if (aborted) throw conflict()
    state.sessions = [...sessions]
    state.pending = [...pending]
    const next = JSON.stringify(state)
    if (next === last) return
    if (new TextEncoder().encode(next).length > 1750000)
      throw Error('Pilot storage full')
    const cmd = version
      ? db
          .prepare(
            'UPDATE checkout SET version=version+1,payload=? WHERE id=1 AND version=?',
          )
          .bind(next, version)
      : db
          .prepare(
            'INSERT OR IGNORE INTO checkout(id,version,payload) VALUES(1,1,?)',
          )
          .bind(next)
    aborted = true
    const r = await cmd.run()
    if (r.meta.changes !== 1) throw conflict()
    aborted = false
    version++
    last = next
  }
  const provider = {
    ...stellar,
    async submit(envelope) {
      await flush()
      return stellar.submit(envelope)
    },
  }
  const store = createStore(provider, state)
  const run = createGateway(store, Date.now, sessions, pending)
  try {
    return await run(data, origin, cookie)
  } finally {
    await flush()
  }
}
async function respond(req, env) {
  const url = new URL(req.url)
  if (url.pathname === '/api/health') {
    const row = await env.DB.prepare(
      'SELECT version FROM checkout WHERE id=1',
    ).first()
    return json({
      ready: true,
      storage: 'D1',
      network: 'Stellar testnet',
      initialized: !!row,
    })
  }
  if (url.pathname === '/api/quote' && req.method === 'GET') return quote(req)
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
    if (!budget.allowed)
      return json({ error: 'Please wait before trying again.' }, 429, {
        'Retry-After': '60',
      })
    const result = await transact(
      env.DB,
      intent,
      origin,
      req.headers.get('cookie') || '',
    )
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
  async fetch(req, env) {
    try {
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
