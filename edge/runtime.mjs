// Optional integration test. Install miniflare@4 as a development tool.
import { Miniflare, Response as WorkerResponse } from 'miniflare'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import assert from 'node:assert/strict'
const live = process.argv.includes('--testnet')
if (!live) await import('../scripts/offline/horizon.cjs')
const run = promisify(execFile)
let submissions = 0
const mf = new Miniflare({
  host: '127.0.0.1',
  port: 0,
  modules: true,
  scriptPath: 'dist/worker/index.js',
  compatibilityDate: '2026-01-01',
  d1Databases: ['DB'],
  bindings: { CREW_ORDER_KEY: randomBytes(32).toString('hex') },
  outboundService: async (request) => {
    const target = new URL(request.url)
    assert.equal(target.origin, 'https://horizon-testnet.stellar.org')
    assert(
      request.method === 'GET' ||
        (request.method === 'POST' && target.pathname === '/transactions'),
    )
    const r = live
      ? await fetch(request.url, {
          method: request.method,
          redirect: 'error',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: request.method === 'POST' ? await request.text() : undefined,
        })
      : await fetch(request.url)
    const headers = Object.fromEntries(r.headers)
    delete headers['content-encoding']
    delete headers['content-length']
    if (
      request.method === 'POST' &&
      new URL(request.url).pathname === '/transactions'
    )
      submissions++
    return new WorkerResponse(await r.arrayBuffer(), {
      status: r.status,
      headers,
    })
  },
})
try {
  const url = await mf.ready
  const db = await mf.getD1Database('DB')
  for (const name of [
    '0000_checkout',
    '0001_orders',
    '0002_payer_activity',
    '0003_ticket_inventory',
  ]) {
    const sql = readFileSync('edge/drizzle/' + name + '.sql', 'utf8').replace(
      /^--.*$/gm,
      '',
    )
    for (const statement of sql.match(
      /CREATE TRIGGER[^]*?END;|CREATE (?!TRIGGER)[^;]+;/g,
    ))
      await db.prepare(statement).run()
  }
  const cron = async () =>
    (await mf.getWorker()).scheduled({ cron: '* * * * *' })
  await cron()
  const health = await (
    await mf.dispatchFetch(new URL('/api/health', url))
  ).json()
  assert(health.ready)
  console.log('Local Worker + D1 migrations and cron passed', health.build)
  if (live) {
    const result = await run(
      process.execPath,
      ['scripts/browser-testnet.mjs', url.port],
      { timeout: 240000 },
    ).catch((e) => {
      console.log(e.stdout.slice(-480), e.stderr.slice(0, 180))
      throw Error('Check original Testnet transaction before retrying')
    })
    assert.match(result.stdout, /^RESULT /m)
    console.log(result.stdout)
    await cron()
    assert.equal(submissions, 1)
    assert.equal(
      (
        await db
          .prepare('SELECT count(*) n FROM crew_order WHERE due IS NULL')
          .first()
      ).n,
      1,
    )
    console.log(
      'Testnet from Worker passed, single submission and no pending order',
    )
  } else {
    for (const mode of ['--organizer', '--solo', '--group']) {
      const result = await run(
        process.execPath,
        ['scripts/offline/walk.mjs', url.port, mode],
        { timeout: 110000 },
      ).catch((e) => {
        console.log('Failed scenario', mode)
        throw Error('Browser failed')
      })
      assert.match(result.stdout, /Delivery blocked/)
      console.log(mode, 'passed')
    }
    await cron()
    assert.equal(submissions, 3)
    assert.equal(
      (
        await db
          .prepare('select count(*) n from crew_order where due is not null')
          .first()
      ).n,
      3,
    )
    console.log('3 pending, no duplicate submissions')
  }
} finally {
  await mf.dispose()
}
