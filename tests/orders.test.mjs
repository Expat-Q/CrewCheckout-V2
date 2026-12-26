import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  Keypair,
  Networks,
  Account,
  Operation,
  TransactionBuilder,
  Asset,
} from '@stellar/stellar-sdk'
import { createStore } from '../service/store.mjs'

// Trusted store interface only. The HTTP gateway verifies wallet ownership.
// Ledger operations here are in-process simulations with generated test keys.
function pilot(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cc-orders-'))
  const file = join(dir, 'db')
  const [merchant, a, b] = Array.from({ length: 3 }, () => Keypair.random())
  const asset = new Asset('USDC', Keypair.random().publicKey())
  const order = {
    action: 'issue',
    merchant: merchant.publicKey(),
    seller: 'Events',
    title: 'Two seats',
    total: '10',
    minutes: 15,
    reference: 'ORDER-9',
    requestId: 'b'.repeat(32),
  }
  const shares = [
    { name: 'Ada', amount: '4' },
    { name: 'Tobi', amount: '6' },
  ]
  let time = Math.floor(Date.now() / 1000)
  const net = Networks.TESTNET
  const provider = {
    submits: 0,
    async merchantCheck() {},
    async payerCheck() {},
    async build(o) {
      const maxTime = time + 120
      const tx = new TransactionBuilder(
        new Account(a.publicKey(), String(o.attempt)),
        {
          networkPassphrase: net,
          fee: '100',
          timebounds: { minTime: 0, maxTime },
        },
      )
      for (const s of o.shares)
        tx.addOperation(
          Operation.payment({
            asset,
            amount: s.amount,
            source: s.address,
            destination: o.merchant,
          }),
        )
      const envelope = tx.build()
      return {
        maxTime,
        unsigned: envelope.toXDR(),
        hash: Buffer.from(envelope.hash()).toString('hex'),
      }
    },
    async preflight() {},
    async submit() {
      this.submits++
      throw Error('simulated timeout')
    },
    async reconcile() {
      return this.proof
    },
  }
  const open = () => createStore(provider, file, () => time)
  let store = open()
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const handle = (data) => store.handle(data)
  async function start() {
    const { id, admin } = await handle(order)
    const call = (token, action = 'get', extra = {}) =>
      handle({ id, token, action, ...extra })
    const { leader } = await call(admin)
    const allocate = () => call(leader, 'allocate', { shares })
    const claim = (token, key) =>
      call(token, 'join', { address: key.publicKey(), asset: 'USDC' })
    const approve = (token, view, key) => {
      const tx = TransactionBuilder.fromXDR(view.unsigned, net)
      tx.sign(key)
      return call(token, 'sign', { signed: tx.toXDR() })
    }
    async function frozen() {
      const {
        invites: [one, two],
      } = await allocate()
      await claim(one, a)
      const { revision } = await claim(two, b)
      await call(leader, 'start', { revision })
      const view = await call(two)
      const first = () => approve(one, view, a)
      const final = () => approve(two, view, b)
      return { view, first, final, one, two }
    }
    return { call, id, admin, leader, allocate, claim, frozen }
  }
  return {
    file,
    open,
    start,
    order,
    a,
    b,
    provider,
    handle,
    get store() {
      return store
    },
    tick: (n) => (time += n),
    restart() {
      store.close()
      store = open()
    },
  }
}
test('Merchant eligibility gates creation. Replay and case-insensitive recovery preserve one order across processes', async (t) => {
  const x = pilot(t)
  const { order, provider, handle } = x
  provider.merchantCheck = async () => {
    throw Error('payment eligibility')
  }
  await assert.rejects(handle(order), /eligibility/)
  assert.deepEqual(x.store.history(order.merchant), [])
  provider.merchantCheck = async () => {}
  const other = x.open()
  const [first, second] = await Promise.all([
    handle(order),
    other.handle({
      ...order,
      total: '10.00',
      reference: ' order-9 ',
      requestId: 'c'.repeat(32),
    }),
  ])
  other.close()
  assert.deepEqual(first, second)
  x.restart()
  provider.merchantCheck = async () => {
    throw Error('offline')
  }
  assert.deepEqual(await handle(order), first)
  assert.deepEqual(
    await handle({
      action: 'recover',
      merchant: order.merchant,
      reference: 'Order-9',
    }),
    first,
  )
  await assert.rejects(handle({ ...order, total: '11' }), /different terms/)
  await assert.rejects(
    handle({ ...order, reference: 'ORDER-2' }),
    /already belongs/,
  )
  await assert.rejects(
    handle({
      action: 'recover',
      merchant: x.a.publicKey(),
      reference: order.reference,
    }),
    /No order/,
  )
  const history = x.store.history(order.merchant)
  assert.equal(history.length, 1)
  assert.equal(history[0].id, first.id)
  assert.ok(!JSON.stringify(history).includes(first.admin))
})
test('Merchant owns invoice. Only the leader allocates, sees invitations and rotates one before signing', async (t) => {
  const x = pilot(t)
  const { admin, leader, id, call, claim, allocate } = await x.start()
  assert.equal(x.store.owner(id, admin), x.order.merchant)
  assert.equal(x.store.owner(id, leader), null)
  assert.equal(x.store.owner(id, 'x'.repeat(32)), null)
  assert.equal((await call(leader)).me, -2)
  await assert.rejects(call(admin, 'allocate'), /leader/)
  await assert.rejects(call(leader, 'cancel'), /merchant/)
  await assert.rejects(
    call(leader, 'allocate', {
      shares: [
        { name: 'A', amount: '3' },
        { name: 'B', amount: '6' },
      ],
      total: '9',
    }),
    /add up/,
  )
  const {
    invites: [one, two],
  } = await allocate()
  await assert.rejects(allocate(), /no longer/)
  assert.equal((await call(admin)).invites, undefined)
  assert.equal((await call(one)).leader, undefined)
  await assert.rejects(claim(leader, x.a), /participant/)
  await assert.rejects(
    call(one, 'join', {
      address: x.a.publicKey(),
      asset: 'USDC',
      feePayer: false,
    }),
    /differs/,
  )
  await claim(one, x.a)
  const peer = (await call(two)).shares[0]
  assert.equal(peer.joined, true)
  for (const field of ['address', 'asset', 'expected', 'cap'])
    assert.equal(peer[field], undefined)
  const swap = { index: 0, generation: 0, previous: x.a.publicKey() }
  await assert.rejects(call(admin, 'replace', swap), /organizer/)
  const after = await call(leader, 'replace', swap)
  await assert.rejects(call(one), /invalid/)
  assert.equal((await call(two)).me, 1)
  await claim(after.invites[0], x.a)
  const ready = await claim(two, x.b)
  assert.equal(ready.status, 'open')
  assert.equal(ready.unsigned, undefined)
  await call(leader, 'start', { revision: ready.revision })
  const frozen = await call(two)
  assert.equal(frozen.shares[0].address, x.a.publicKey())
  assert.equal((await call(leader)).unsigned, undefined)
  assert.equal((await call(admin)).unsigned, undefined)
})
test('Readiness guard persists private remediation and a shared owner when leader preflight fails', async (t) => {
  const x = pilot(t)
  const { admin, leader, call, claim, allocate } = await x.start()
  const {
    invites: [one, two],
  } = await allocate()
  const fail = async () => {
    throw Object.assign(Error(), {
      payer: 0,
      publicMessage: 'Private balance issue.',
    })
  }
  x.provider.payerCheck = fail
  await assert.rejects(claim(one, x.a), /Private/)
  x.restart()
  assert.equal((await call(one)).shares[0].joined, false)
  assert.match((await call(admin)).blocker, /Ada/)
  assert.doesNotMatch((await call(leader)).blocker, /Private/)
  x.provider.payerCheck = async () => {}
  await claim(one, x.a)
  assert.equal((await call(admin)).blocker, undefined)
  x.provider.build = fail
  const { revision } = await claim(two, x.b)
  await assert.rejects(call(leader, 'start', { revision }), /Ada/)
  assert.match((await call(one)).blocker, /Private/)
  assert.doesNotMatch((await call(two)).blocker, /Private/)
  assert.equal((await call(leader)).shares[1].joined, true)
})
test('Temporary final check keeps signing. Changed terms halt the attempt without allowing duplicate payment', async (t) => {
  const x = pilot(t)
  const { admin, call, frozen } = await x.start()
  const { one, first, final } = await frozen()
  await first()
  x.provider.preflight = async () => {
    throw Object.assign(Error(), { retryable: true })
  }
  await assert.rejects(final(), /unchanged/)
  assert.equal((await call(admin)).status, 'signing')
  assert.deepEqual(
    (await call(admin)).shares.map((s) => s.signed),
    [true, false],
  )
  x.provider.preflight = async () => {
    throw Object.assign(Error(), {
      retryable: false,
      payer: 0,
      publicMessage: 'Limit changed.',
    })
  }
  await assert.rejects(final(), /Frozen/)
  assert.match((await call(one)).blocker, /Limit changed/)
  const v = await call(admin)
  assert.equal(v.status, 'cancelled')
  assert.equal(v.uncertain, true)
  await assert.rejects(
    call(admin, 'retry', { attempt: 1 }),
    /confirmed failure/,
  )
  assert.equal(x.provider.submits, 0)
})
test('A restarted browserless worker escalates missing proof, never resubmits, and records late success and delivery once', async (t) => {
  const x = pilot(t)
  const { admin, leader, call, frozen } = await x.start()
  const { first, final } = await frozen()
  await first()
  assert.equal((await final()).status, 'pending')
  await assert.rejects(call(admin, 'deliver', { attempt: 1 }), /confirmed/)
  x.restart()
  x.tick(601)
  assert.equal((await x.store.sweep()).escalated, 1)
  const v = await call(admin)
  assert.ok(v.uncertain && v.escalated && v.lastChecked)
  await assert.rejects(
    call(admin, 'retry', { attempt: 1 }),
    /confirmed failure/,
  )
  x.tick(301)
  x.provider.proof = { status: 'settled', ledger: 21, fee: '200' }
  const other = x.open()
  await Promise.all([x.store.sweep(), other.sweep()])
  other.close()
  assert.equal(x.provider.submits, 1)
  assert.equal(x.store.history(x.order.merchant)[0].status, 'settled')
  await assert.rejects(call(leader, 'deliver', { attempt: 1 }), /merchant/)
  await assert.rejects(call(admin, 'deliver', { attempt: 2 }), /changed/)
  const delivered = await call(admin, 'deliver', { attempt: 1 })
  x.tick(120)
  assert.equal(
    delivered.deliveredAt,
    (await call(admin, 'deliver', { attempt: 1 })).deliveredAt,
  )
  assert.equal(x.store.history(x.order.merchant)[0].delivered, true)
  const db = new DatabaseSync(x.file)
  assert.equal(db.prepare('SELECT count(*) n FROM crew_outbox').get().n, 1)
  db.close()
})
test('A proved failure or unsigned cancellation can restart with fresh roles, immutable invoice and stale-action rejection', async (t) => {
  const x = pilot(t)
  const { admin, leader, call, frozen } = await x.start()
  const { first, final, one } = await frozen()
  await first()
  x.provider.proof = { status: 'failed', ledger: 800, fee: '200' }
  assert.equal((await final()).status, 'failed')
  const next = await call(admin, 'retry', { attempt: 1 })
  assert.equal(next.attempt, 2)
  assert.equal(next.status, 'allocating')
  assert.equal(next.reference, x.order.reference)
  assert.equal(next.shares.length, 0)
  await assert.rejects(call(leader), /invalid/)
  await assert.rejects(call(one), /invalid/)
  await assert.rejects(call(admin, 'cancel', { attempt: 1 }), /changed/)
  await call(admin, 'cancel', { attempt: 2 })
  assert.equal((await call(admin, 'retry', { attempt: 2 })).attempt, 3)
})

test('Source reservation survives frozen cancellation and expiry, releases only on confirmed evidence', async (t) => {
  const x = pilot(t)
  const { admin, call, frozen } = await x.start()
  const { first } = await frozen()
  await first()
  const stopped = await call(admin, 'cancel', { attempt: 1 })
  assert.equal(stopped.uncertain, true)
  x.tick(900)
  await x.store.sweep()
  const other = await x.handle({
    ...x.order,
    requestId: 'z'.repeat(32),
    reference: 'Second',
  })
  const leader = (
    await x.handle({ id: other.id, token: other.admin, action: 'get' })
  ).leader
  const { invites } = await x.handle({
    action: 'allocate',
    id: other.id,
    token: leader,
    shares: [
      { name: 'Alice', amount: '3' },
      { name: 'Bob', amount: '7' },
    ],
  })
  const claim = () =>
    x.handle({
      action: 'join',
      id: other.id,
      token: invites[0],
      address: x.a.publicKey(),
      asset: 'USDC',
    })
  await assert.rejects(claim(), /fee payer/)
  assert.match(
    (await x.handle({ action: 'get', id: other.id, token: leader })).blocker,
    /Alice/,
  )
  x.provider.proof = { status: 'settled', ledger: 90, fee: '200' }
  x.tick(10)
  await x.store.sweep()
  assert.equal((await call(admin)).status, 'settled')
  assert.equal((await claim()).shares[0].joined, true)
})

test('Only the matching expired hash with a checked unused sequence can exit review without a receipt', async (t) => {
  const x = pilot(t)
  const { admin, call, frozen } = await x.start()
  const { first, view } = await frozen()
  await first()
  await call(admin, 'cancel', { attempt: 1 })
  x.tick(130)
  x.provider.proof = {
    status: 'unpaid',
    hash: 'b'.repeat(64),
    closedAt: view.maxTime + 1,
    checkedLedger: 456,
  }
  await x.store.sweep()
  assert.equal((await call(admin)).uncertain, true)
  x.provider.proof.hash = view.hash
  x.tick(7)
  await x.store.sweep()
  const closed = await call(admin)
  assert.equal(closed.status, 'unpaid')
  assert.equal(closed.uncertain, false)
  assert.equal(closed.ledger, undefined)
  await assert.rejects(call(admin, 'deliver', { attempt: 1 }))
  assert.equal((await call(admin, 'retry', { attempt: 1 })).attempt, 2)
})

test('Only the leader can start, with all buyers still present and current consent', async (t) => {
  const x = pilot(t)
  const { admin, leader, call, allocate, claim } = await x.start()
  const {
    invites: [a, b],
    revision: r,
  } = await allocate()
  await assert.rejects(call(leader, 'start', { revision: r }), /everyone/)
  await call(b, 'requestChange')
  assert.equal((await call(a)).shares[1].needsChange, undefined)
  assert.equal((await call(a)).shares[1].amount, '0')
  assert.equal((await call(a)).shares[1].name, 'Payer 2')
  assert.equal((await call(leader)).shares[1].needsChange, true)
  await claim(a, x.a)
  const { revision } = await claim(b, x.b)
  for (const token of [a, b, admin])
    await assert.rejects(call(token, 'start', { revision }), /leader/)
  await assert.rejects(call(b, 'requestChange'), /wallet/)
  const leave = {
    address: x.b.publicKey(),
    reference: x.order.reference,
    attempt: 1,
  }
  await call(b, 'leave', leave)
  await assert.rejects(call(leader, 'start', { revision }), /changed/)
  const again = await claim(b, x.b)
  await call(leader, 'start', { revision: again.revision })
  await assert.rejects(call(b, 'leave', leave), /locked/)
  const locked = await call(leader)
  await assert.rejects(
    call(leader, 'revise', { revision: locked.revision }),
    /no longer/,
  )
})
test('Correction invalidates every payer invitation and approval without changing sale terms', async (t) => {
  const x = pilot(t)
  Object.assign(x.order, {
    eventDate: '2027-02-14',
    quantity: '2',
    delivery: 'At the door',
    support: 'Team',
    policy: 'Final sale',
  })
  const { admin, leader, call, allocate, claim } = await x.start()
  const {
    invites: [a, b],
    revision,
  } = await allocate()
  const terms = await claim(a, x.a)
  const shares = [
    { name: 'K', amount: '7' },
    { name: 'P', amount: '3' },
  ]
  await assert.rejects(call(leader, 'revise', { shares, revision }), /changed/)
  await assert.rejects(
    call(admin, 'revise', { shares, revision: terms.revision }),
    /leader/,
  )
  const revised = await call(leader, 'revise', {
    revision: terms.revision,
    shares,
    total: '11',
    policy: 'Other',
  })
  x.restart()
  for (const token of [a, b])
    await assert.rejects(call(token), { httpStatus: 410 })
  await assert.rejects(call('x'.repeat(32)), { httpStatus: 403 })
  assert.equal(
    revised.shares.some((s) => s.joined),
    false,
  )
  assert.equal(revised.policy, x.order.policy)
  assert.equal(revised.total, x.order.total)
  await assert.rejects(
    x.handle({ ...x.order, delivery: 'Elsewhere' }),
    /different terms/,
  )
  await assert.rejects(
    x.handle({ ...x.order, eventDate: '2027-02-29' }),
    /valid event/,
  )
  await call(admin, 'cancel', { attempt: 1 })
  const retry = await call(admin, 'retry', { attempt: 1 })
  assert.equal(retry.delivery, x.order.delivery)
})
test('A withdrawal while a payment is being built prevents the stale signing session', async (t) => {
  const x = pilot(t)
  const { leader, call, allocate, claim } = await x.start()
  const {
    invites: [a, b],
  } = await allocate()
  await claim(a, x.a)
  const { revision } = await claim(b, x.b)
  const build = x.provider.build
  x.provider.build = async (o) => {
    await call(b, 'leave', {
      address: x.b.publicKey(),
      reference: x.order.reference,
      attempt: 1,
    })
    return build(o)
  }
  await assert.rejects(call(leader, 'start', { revision }), /changed/)
  assert.equal((await call(leader)).status, 'open')
})
test('Signing requires a usable 90 seconds even after network checks', async (t) => {
  const x = pilot(t)
  const { leader, call, allocate, claim } = await x.start()
  const {
    invites: [a, b],
  } = await allocate()
  await claim(a, x.a)
  const { revision } = await claim(b, x.b)
  const build = x.provider.build
  x.provider.build = async (o) => {
    const result = await build(o)
    x.tick(31)
    return result
  }
  await assert.rejects(
    call(leader, 'start', { revision }),
    /valid signing window/,
  )
  x.tick(780)
  await assert.rejects(call(leader, 'start', { revision }), /90 seconds/)
  assert.equal((await call(leader)).hash, undefined)
})

test('Full payment needs one exact share and payer signature. A timeout stays pending', async (t) => {
  const x = pilot(t)
  const { call, leader, admin, claim } = await x.start()
  for (const shares of [[], [{ name: 'Buyer', amount: '9' }]]) {
    await assert.rejects(call(leader, 'allocate', { shares }))
  }
  const {
    invites: [payer],
  } = await call(leader, 'allocate', {
    shares: [{ name: 'Buyer', amount: '10' }],
  })
  await assert.rejects(claim(leader, x.a))
  const { revision } = await claim(payer, x.a)
  await assert.rejects(call(payer, 'start', { revision }))
  await call(leader, 'start', { revision })
  const view = await call(payer)
  const tx = TransactionBuilder.fromXDR(view.unsigned, Networks.TESTNET)
  assert.equal(tx.operations.length, 1)
  assert.equal(tx.operations[0].amount, '10.0000000')
  assert.equal(tx.fee, '100')
  tx.sign(x.a)
  const signed = tx.toXDR()
  await call(payer, 'sign', { signed })
  assert.equal((await call(admin)).status, 'pending')
  await assert.rejects(call(payer, 'sign', { signed }))
  assert.equal(x.provider.submits, 1)
})

test('Unused links lose details after seven days while references remain reserved', async (t) => {
  const x = pilot(t),
    { call, admin } = await x.start()
  await assert.rejects(call(admin, 'archive', { attempt: 1 }), /Resolve/)
  x.tick(900 + 7 * 86400 - 1)
  await x.store.sweep()
  assert.equal((await call(admin)).status, 'expired')
  x.tick(2)
  assert.equal((await x.store.sweep()).errors, 0)
  x.restart()
  assert.deepEqual(x.store.history(x.order.merchant), [])
  await assert.rejects(call(admin), (e) => e.httpStatus === 410)
  await assert.rejects(x.handle(x.order), (e) => e.httpStatus === 410)
})
test('Closed links archive after thirty days and a manual restore persists', async (t) => {
  const x = pilot(t),
    { call, admin, leader } = await x.start()
  await call(admin, 'cancel', { attempt: 1 })
  await assert.rejects(call(leader, 'archive', { attempt: 1 }))
  x.tick(30 * 86400 - 1)
  await x.store.sweep()
  assert.ok(!(await call(admin)).archived)
  x.tick(2)
  await x.store.sweep()
  assert.equal((await call(admin)).archived, true)
  await call(admin, 'unarchive', { attempt: 1 })
  await x.store.sweep()
  assert.equal((await call(admin)).archived, false)
})
