import test from 'node:test'
import assert from 'node:assert/strict'
import { pilotLimits } from '../service/pilot-limits.mjs'
import { accountLimits, limits, localAccounts } from '../service/gateway.mjs'
import { budget } from '../edge/storage.mjs'
import { localD1 } from './fixtures/local-d1.mjs'
import { database } from '../postgres/database.mjs'
import { Keypair } from '@stellar/stellar-sdk'
import { harness, proofs } from './fixtures/gateway.mjs'

test('Pilot counters isolate browsers, maintain process cap without cookies and reset after a minute', () => {
  let time = 0
  const allow = pilotLimits({ issue: 8 }, () => time)
  const req = (cookie = '') =>
    new Request('https://pilot.test/api/crew', { headers: { cookie } })
  const first = allow('issue', req())
  assert.ok(first.allowed)
  assert.match(first.cookie, /HttpOnly; SameSite=Strict; Secure/)
  assert.ok(allow('issue', req(first.cookie)).allowed)
  assert.equal(allow('issue', req(first.cookie)).allowed, false)
  for (let i = 0; i < 6; i++) assert.ok(allow('issue', req()).allowed)
  assert.equal(allow('issue', req()).allowed, false)
  time = 60000
  assert.ok(allow('issue', req(first.cookie)).allowed)
})

test('process ceiling accommodates multiple accounts and still bounds cookieless SDK traffic', () => {
  const allow = pilotLimits(limits, () => 0, accountLimits)
  const req = new Request('https://pilot.test/api/v1/checkout')
  for (let n = 0; n < limits.sdkStatus; n++)
    assert.deepEqual(allow('sdkStatus', req), { allowed: true })
  assert.equal(allow('sdkStatus', req).allowed, false)
  for (const action of ['sdkStatus', 'reserveTicket', 'personal']) {
    assert.ok(limits[action] > accountLimits[action])
    let time = 0
    const charge = localAccounts(() => time)
    for (let n = 0; n < accountLimits[action]; n++)
      assert.ok(charge(action, 'alice'))
    assert.equal(charge(action, 'alice'), false)
    assert.ok(charge(action, 'bob'))
    time += 60000
    assert.ok(charge(action, 'alice'))
  }
})

async function sharedLimits(t, db) {
  const clock = Date.now()
  t.mock.method(Date, 'now', () => clock)
  const run = harness(t, db)
  const prove = proofs(run)
  const alice = Keypair.random()
  const bob = Keypair.random()
  const merchant = alice.publicKey()
  const rotate = { action: 'sdkRotate', merchant }
  const grant = (await prove(rotate, alice)).body
  const status = {
    action: 'sdkStatus',
    apiKey: grant.key,
    merchant,
    reference: 'missing',
  }
  await assert.rejects(
    run({ ...status, apiKey: 'bad' }),
    (e) => e.httpStatus === 401,
  )
  // Seed the minute at the cap. A forged key cannot charge Alice.
  assert.ok(await budget(db, 'sdkStatus', 1, merchant))
  const update = db.prepare('UPDATE crew_budget SET used=? WHERE action=?')
  const { digest } = await import('../edge/storage.mjs')
  const { getNetwork } = await import('../service/network.mjs')
  const scope = 'sdkStatus/' + digest(getNetwork().id + '/' + merchant)
  await update.bind(accountLimits.sdkStatus, scope).run()
  await assert.rejects(run(status), (e) => e.httpStatus === 429)
  const other = bob.publicKey()
  const apiKey = (await prove({ ...rotate, merchant: other }, bob)).body.key
  await assert.rejects(
    run({ ...status, apiKey, merchant: other }),
    (e) => e.httpStatus === 404,
  )
  const reserve = {
    action: 'reserveTicket',
    buyer: merchant,
    id: 'a'.repeat(32),
    tier: 0,
  }
  assert.ok(await budget(db, 'reserveTicket', 1, merchant))
  await update
    .bind(
      accountLimits.reserveTicket,
      'reserveTicket/' + digest(getNetwork().id + '/' + merchant),
    )
    .run()
  await assert.rejects(prove(reserve, bob), (e) => e.httpStatus === 403)
  await assert.rejects(prove(reserve, alice), (e) => e.httpStatus === 429)
  await assert.rejects(
    prove({ ...reserve, buyer: other }, bob),
    (e) => e.httpStatus === 404,
  )
  assert.ok(await budget(db, 'personal', 1, merchant))
  assert.equal(await budget(db, 'personal', 1, merchant), false)
  assert.ok(await budget(db, 'personal', 1, other))
}
test('D1 uses independent verified accounts across requests', (t) =>
  sharedLimits(t, localD1(t)))
const url = process.env.CREW_PERSONAL_TEST_DATABASE_URL
if (url)
  test('PostgreSQL uses independent verified accounts across requests', async (t) => {
    assert.ok(
      ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname),
    )
    const db = database(url)
    t.after(() => db.close())
    await sharedLimits(t, db)
  })
