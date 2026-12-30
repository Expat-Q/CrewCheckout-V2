import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../scheduler/worker.mjs'
import { GET } from '../app/api/cron/route.ts'

test('timer requires configuration, checks acknowledgement, recovers on next tick', async (t) => {
  const env = { CRON_SECRET: 'test-only' }
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://crew-checkout.vercel.app/api/cron')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer test-only')
    calls++
    if (calls === 1) throw new Error('offline')
    if (calls === 2) return new Response(null, { status: 503 })
    if (calls === 3) return Response.json({})
    return Response.json({ ok: true, examined: 30 })
  })
  await assert.rejects(worker.scheduled({}, {}), /credential/)
  await assert.rejects(worker.scheduled({}, env), /offline/)
  await assert.rejects(worker.scheduled({}, env), /503/)
  await assert.rejects(worker.scheduled({}, env), /acknowledgement/)
  await worker.scheduled({}, env)
  assert.equal(calls, 4)
})
test('cron denies unauthenticated requests before accessing PostgreSQL', async () => {
  process.env.CREW_ENVIRONMENT = 'sandbox'
  process.env.CRON_SECRET = 'test-only'
  for (const authorization of ['', 'Bearer wrong', 'Bearer test-fail']) {
    const response = await GET(
      new Request('https://localhost/api/cron', { headers: { authorization } }),
    )
    assert.equal(response.status, 401)
  }
})
