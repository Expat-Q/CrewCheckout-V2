import { harness, proofs, key } from './fixtures/gateway.mjs'
import { database } from '../postgres/database.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@stellar/stellar-sdk'
import { createStore } from '../service/store.mjs'
import * as stellar from '../service/stellar.mjs'

import { paymentLedger } from './fixtures/payments.mjs'
import { localD1 } from './fixtures/local-d1.mjs'

async function exercise(t, DB, refund = false) {
  const run = harness(t, DB)
  const lead = Keypair.random()
  const recipient = Keypair.random()
  const payers = [lead, Keypair.random()]
  const creator = lead.publicKey()
  const merchant = recipient.publicKey()
  const { sent, parse } = paymentLedger(t, merchant, payers, () =>
    Math.floor(Date.now() / 1000),
  )
  const prove = proofs(run)
  const publish = {
    action: 'publishEvent',
    merchant,
    requestId: key(),
    title: 'Lagos Live',
    seller: 'Lagos',
    venue: 'Hall A',
    support: 'contact@example.org',
    eventDate: '2099-02-03',
    eventTime: '19:00',
    timeZone: 'Africa/Lagos',
    tiers: [
      { name: 'Standard', price: '10', capacity: 1 },
      { name: 'VIP', price: '20', capacity: 2 },
    ],
  }
  await assert.rejects(prove(publish, lead))
  await assert.rejects(prove({ ...publish, tiers: [] }, recipient))
  const event = (await prove(publish, recipient)).body.id
  assert.equal((await prove(publish, recipient)).body.id, event)
  assert.equal(
    (await prove({ action: 'myEvents', merchant }, recipient)).body.events[0]
      .id,
    event,
  )
  const available = async () =>
    (await run({ action: 'event', id: event })).body.tiers.map(
      (t) => t.available,
    )
  assert.deepEqual(await available(), [1, 2])
  const reserve = {
    action: 'reserveTicket',
    buyer: creator,
    requestId: key(),
    tier: 0,
    id: event,
    total: '0.1',
  }
  await assert.rejects(run(reserve))
  const { body: link } = await prove(reserve, lead)
  const { id, leader } = link
  assert.equal(link.admin, undefined)
  assert.deepEqual((await prove(reserve, lead)).body, link)
  await assert.rejects(
    prove(
      { ...reserve, requestId: key(), buyer: payers[1].publicKey() },
      payers[1],
    ),
  )
  assert.deepEqual(await available(), [0, 2])
  const get = async (token = leader) =>
    (await run({ action: 'get', id, token })).body
  const { reference, total, admission } = await get()
  assert.equal(admission, undefined)
  assert.equal(total, '10')
  const allocate = (shares) =>
    run({ action: 'allocate', id, token: leader, shares })
  const shares = [
    { amount: '4', name: 'Ada' },
    { amount: '6', name: 'Tobi' },
  ]
  const {
    body: { invites },
  } = await allocate(shares)
  assert.equal(new Set(invites).size, 2)
  const join = (i, k) =>
    prove(
      {
        action: 'join',
        id,
        token: invites[i],
        address: k.publicKey(),
        merchant,
        reference,
        attempt: 1,
        asset: 'USDC',
        amount: shares[i].amount,
        cap: shares[i].amount,
        feePayer: i === 0,
        feeStroops: i === 0 ? 200 : 0,
      },
      k,
    )
  await assert.rejects(join(0, recipient))
  for (const [i, k] of payers.entries()) {
    const payer = await get(invites[i])
    assert.equal(payer.ticketBuyer, undefined)
    assert.equal(payer.invites, undefined)
    await join(i, k)
    if (!i) await assert.rejects(join(1, k))
  }
  assert.equal(sent.length, 0)
  await run({
    action: 'start',
    id,
    token: leader,
    revision: (await get()).revision,
  })
  for (const [i, k] of payers.entries()) {
    const tx = parse((await get(invites[i])).unsigned)
    assert.ok(tx.operations.every((op) => op.destination === merchant))
    assert.equal(tx.operations[i].source, k.publicKey())
    assert.equal(Number(tx.operations[i].amount), Number(shares[i].amount))
    tx.sign(k)
    await run({ action: 'sign', id, token: invites[i], signed: tx.toXDR() })
  }
  assert.equal((await get()).status, 'settled')
  assert.equal(sent.length, 1)

  const find = { action: 'myTickets', id: event, buyer: creator }
  await assert.rejects(prove(find, payers[1]))
  assert.equal((await prove(find, lead)).body.links[0].leader, leader)
  assert.equal(
    (await prove({ ...find, buyer: payers[1].publicKey() }, payers[1])).body
      .links.length,
    0,
  )
  const history = await prove({ action: 'history', merchant }, recipient)
  const ticket = history.body.orders.find((order) => order.id === id)
  assert.equal(ticket.eventId, event)
  assert.equal(ticket.admission, undefined)
  const code = (await get()).admission
  assert.equal(code.length, 12)
  assert.equal((await get(invites[0])).admission, undefined)
  const {
    body: { admin },
    cookie,
  } = await prove({ action: 'recover', merchant, reference }, recipient)
  const admit = {
    action: 'deliver',
    id,
    token: admin,
    reference,
    attempt: 1,
    admission: code,
  }
  const recoveredStatus = async () =>
    (await prove(find, lead)).body.links[0].status
  assert.equal(await recoveredStatus(), 'Paid · Show entry code')
  if (refund) {
    const command = async (action, details = {}) =>
      (await run({ action, id, token: admin, ...details }, cookie)).body
    const { revision } = await command('get')
    const { refund: plan } = await command('prepareRefund', {
      amount: '10',
      revision,
    })
    assert.equal(await recoveredStatus(), 'Refund pending')
    assert.equal((await get()).admission, undefined)
    const tx = parse(plan.unsigned)
    tx.sign(recipient)
    await command('submitRefund', { hash: plan.hash, signed: tx.toXDR() })
    assert.equal((await command('get')).refunded, '10.0000000')
    assert.equal(await recoveredStatus(), 'Refunded')
    assert.equal((await get()).admission, undefined)
    await assert.rejects(prove(admit, recipient))
    return
  }
  await assert.rejects(prove({ ...admit, admission: 'wrong' }, recipient))
  assert.equal((await prove(admit, recipient)).body.delivered, true)
  assert.equal(await recoveredStatus(), 'Checked in')
  await assert.rejects(prove(admit, recipient))
  assert.equal((await get()).admission, undefined)
  assert.deepEqual(await available(), [0, 2])
}
test('Tickets · SQLite publish, hold, split and single admission', (t) =>
  exercise(t))
test('Tickets · D1 publish, hold, split and single admission', (t) =>
  exercise(t, localD1(t)))
test('Tickets · an expired seat can be taken once and never restarted', async (t) => {
  let now = 1900000000
  const store = createStore(
    { merchantCheck: async () => {} },
    ':memory:',
    () => now,
  )
  t.after(() => store.close())
  const merchant = Keypair.random().publicKey()
  const { id } = await store.tickets({
    action: 'publishEvent',
    merchant,
    requestId: key(),
    title: 'Test',
    seller: 'Test',
    venue: 'Hall',
    support: 'email',
    eventDate: '2099-02-03',
    eventTime: '19:00',
    timeZone: 'Africa/Lagos',
    tiers: [{ name: 'VIP', price: '3', capacity: 1 }],
  })
  const reserve = () =>
    store.tickets({
      action: 'reserveTicket',
      buyer: Keypair.random().publicKey(),
      id,
      tier: 0,
      requestId: key(),
    })
  const results = await Promise.allSettled([reserve(), reserve()])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const first = results.find((r) => r.value).value
  const get = () =>
    store.handle({ action: 'get', id: first.id, token: first.leader })
  const { reference } = await get()
  now += 901
  const next = await reserve()
  assert.notEqual(next.id, first.id)
  assert.equal((await get()).status, 'expired')
  const { admin } = await store.handle({
    action: 'recover',
    merchant,
    reference,
  })
  await assert.rejects(
    store.handle({ action: 'retry', id: first.id, token: admin, attempt: 1 }),
  )
  const solo = await store.handle({
    action: 'allocate',
    id: next.id,
    token: next.leader,
    shares: [{ name: 'Ada', amount: '3' }],
  })
  assert.equal(solo.invites.length, 1)
})

const url = process.env.CREW_PERSONAL_TEST_DATABASE_URL
if (url)
  test('Tickets · PostgreSQL payment and admission', async (t) => {
    assert.ok(
      ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname),
    )
    const db = database(url)
    t.after(() => db.close())
    await exercise(t, db)
  })

test('Ticket recovery reflects pending and completed refunds and blocks entry', (t) =>
  exercise(t, null, true))
test('D1 ticket recovery reflects pending and completed refunds', (t) =>
  exercise(t, localD1(t), true))
