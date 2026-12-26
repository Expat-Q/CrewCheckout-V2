// Run against an empty disposable local database only. No external payments.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { database } from '../postgres/database.mjs'
import {
  budget,
  checkKey,
  credentials,
  readOrders,
  writeOrder,
} from '../edge/storage.mjs'
import { sweep } from '../edge/coordinator.mjs'
const url = process.env.CREW_TEST_DATABASE_URL
assert.ok(
  url && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname),
  'Use a disposable local PostgreSQL database',
)
const a = database(url),
  b = database(url)
const key = randomBytes(32).toString('hex')
const env = (DB) => ({ DB, CREW_ORDER_KEY: key })
try {
  await Promise.all([checkKey(env(a)), checkKey(env(b))])
  await assert.rejects(
    checkKey({ ...env(b), CREW_ORDER_KEY: '0'.repeat(64) }),
    /installation key/,
  )
  const id = randomUUID(),
    merchant = randomUUID()
  const record = (id, ref, source, request) => ({
    orders: [{ id, merchant, ref, terms: 'test' }],
    crew: [
      {
        id,
        activeSource: source,
        body: JSON.stringify({
          status: 'allocating',
          expires: Math.floor(Date.now() / 1000) + 900,
        }),
      },
    ],
    requests: [{ id, request }],
    archive: [],
  })
  const row = record(id, 'one', id, id)
  await writeOrder(a, row, 0)
  const conflict = (e) => e.conflict === true
  await assert.rejects(
    writeOrder(b, record(randomUUID(), 'two', id, randomUUID()), 0),
    conflict,
  )
  await assert.rejects(
    writeOrder(b, record(randomUUID(), 'two', null, id), 0),
    conflict,
  )
  const races = await Promise.allSettled([
    writeOrder(a, row, 1),
    writeOrder(b, row, 1),
  ])
  assert.equal(races.filter((r) => r.status === 'fulfilled').length, 1)
  assert.ok(races.find((r) => r.status === 'rejected').reason.conflict)
  assert.equal((await readOrders(b, { action: 'history', merchant })).length, 1)
  assert.equal(
    (await readOrders(b, { action: 'history', merchant, offset: 1 })).length,
    0,
  )
  const nonce = randomBytes(24).toString('base64url')
  const login = await credentials(a, '')
  await login.save(
    new Map(),
    new Map([[nonce, { expires: Date.now() + 60000 }]]),
  )
  const reads = await Promise.all(
    [a, b].map((db) => credentials(db, '', { nonce })),
  )
  assert.equal(
    reads.reduce((n, r) => n + r.pending.size, 0),
    1,
  )
  assert.equal(await budget(a, id, 1), true)
  assert.equal(await budget(b, id, 1), false)
  assert.equal((await sweep(env(b))).errors, 0)
  console.log(
    'PostgreSQL migration, key binding, exclusivity, version race, history, nonce, budget and sweep passed',
  )
} finally {
  await Promise.all([a.close(), b.close()])
}
