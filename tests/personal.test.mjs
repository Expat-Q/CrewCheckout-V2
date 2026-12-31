import { harness, proofs, key } from './fixtures/gateway.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@stellar/stellar-sdk'
import { createStore } from '../service/store.mjs'
import * as stellar from '../service/stellar.mjs'
import { database } from '../postgres/database.mjs'
import { paymentLedger } from './fixtures/payments.mjs'
import { localD1 } from './fixtures/local-d1.mjs'

async function exercise(t, DB, collection, stop = false) {
  const run = harness(t, DB)
  const lead = Keypair.random()
  const recipient = collection ? lead : Keypair.random()
  const payers = [collection ? Keypair.random() : lead, Keypair.random()]
  const creator = lead.publicKey()
  const merchant = recipient.publicKey()
  const { sent, parse } = paymentLedger(t, merchant, payers, () =>
    Math.floor(Date.now() / 1000),
  )
  const prove = proofs(run)
  const reference = 'Dinner-1'
  const intent = {
    action: 'personal',
    creator,
    merchant,
    title: 'Dinner',
    seller: 'Friends',
    total: '10',
    minutes: 15,
    requestId: key(),
    reference,
  }
  await assert.rejects(run(intent))
  await assert.rejects(prove(intent, payers[1]))
  const { body: link, cookie } = await prove(intent, lead)
  const { id, leader } = link
  assert.ok(leader && id)
  assert.equal(link.admin, undefined)
  assert.deepEqual((await prove(intent, lead)).body, link)
  await assert.rejects(
    prove({ ...intent, merchant: payers[1].publicKey() }, lead),
  )
  const history = { action: 'personalHistory', creator, offset: 0 }
  await assert.rejects(run(history))
  await assert.rejects(prove(history, payers[1]))
  assert.equal((await run(history, cookie)).body.orders[0].leader, leader)
  const get = async (token = leader) =>
    (await run({ action: 'get', id, token })).body
  const kind = collection ? 'collection' : 'personal'
  const view = await get()
  assert.equal(view.kind, kind)
  assert.equal(view.creator, creator)
  assert.equal(view.merchant, merchant)
  const allocate = (shares) =>
    run({ action: 'allocate', id, token: leader, shares })
  if (!collection)
    await assert.rejects(allocate([{ amount: '10', name: 'Solo' }]))
  const shares = [
    { amount: '4', name: 'Ada' },
    { amount: '6', name: 'Tobi' },
  ]
  const {
    body: { invites },
  } = await allocate(shares)
  assert.equal(new Set(invites).size, 2)
  const cancel = { action: 'cancel', id, token: leader, reference, attempt: 1 }
  await assert.rejects(run(cancel, cookie))
  await assert.rejects(prove(cancel, payers[1]))
  if (!collection) await assert.rejects(prove(cancel, recipient))
  await assert.rejects(prove({ ...cancel, token: invites[0] }, lead))
  await assert.rejects(prove({ ...cancel, attempt: 2 }, lead))
  await assert.rejects(prove({ ...cancel, reference: 'wrong' }, lead))
  if (stop && collection) {
    const { body } = await prove(cancel, lead)
    assert.equal(body.status, 'cancelled')
    assert.equal(body.uncertain, false)
    await assert.rejects(prove(cancel, lead))
    assert.equal((await get(invites[0])).status, 'cancelled')
    return
  }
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
    assert.equal(payer.kind, kind)
    assert.equal(payer.creator, creator)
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
    if (stop && i === 1) {
      const { body } = await prove(cancel, lead)
      assert.equal(body.status, 'cancelled')
      assert.equal(body.uncertain, true)
      assert.ok(body.hash)
      await assert.rejects(
        run({ action: 'sign', id, token: invites[i], signed: tx.toXDR() }),
      )
      assert.equal(sent.length, 0)
      return
    }
    await run({ action: 'sign', id, token: invites[i], signed: tx.toXDR() })
  }
  assert.equal((await get()).status, 'settled')
  assert.equal(sent.length, 1)
  await assert.rejects(prove(cancel, lead), (e) => e.httpStatus === 409)
  for (const action of [
    'deliver',
    'archive',
    'retry',
    'prepareRefund',
    'submitRefund',
  ])
    await assert.rejects(run({ id, token: leader, action, attempt: 1 }, cookie))
  for (const signer of new Set([lead, recipient])) {
    const wallet = signer.publicKey()
    const sales = (
      await prove({ action: 'history', merchant: wallet, offset: 0 }, signer)
    ).body
    assert.equal(sales.orders.length, 0)
    assert.equal(sales.summary.confirmedUsdc, '0')
    await assert.rejects(
      prove({ action: 'recover', merchant: wallet, reference }, signer),
    )
  }
  const item = (
    await prove({ action: 'activity', payer: payers[1].publicKey() }, payers[1])
  ).body.items[0]
  assert.equal(item.id, id)
  assert.equal(item.kind, kind)
  assert.equal(item.merchant, merchant)
  const saved = (await prove(history, lead)).body.orders
  assert.equal(saved.length, 1)
  assert.equal(saved[0].status, 'settled')
  assert.equal(saved[0].leader, leader)
  assert.equal(saved[0].attempt, 1)
  // The receiving wallet can still create its own unrelated business invoice.
  const { creator: _, ...sale } = intent
  const business = (await prove({ ...sale, action: 'issue' }, recipient)).body
  assert.notEqual(business.id, id)
  assert.ok(business.admin)
}
for (const collection of [false, true]) {
  const mode = collection ? 'collection' : 'third-party split'
  test(mode + ' · SQLite signed flow and isolation', (t) =>
    exercise(t, null, collection),
  )
  test(mode + ' · D1 signed flow and isolation', (t) =>
    exercise(t, localD1(t), collection),
  )
  test(mode + ' · organizer cancellation preserves payment checks', (t) =>
    exercise(t, localD1(t), collection, true),
  )
  const url = process.env.CREW_PERSONAL_TEST_DATABASE_URL
  if (url)
    test(mode + ' · PostgreSQL signed flow and isolation', async (t) => {
      assert.ok(
        ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname),
      )
      const db = database(url)
      t.after(() => db.close())
      await exercise(t, db, collection)
    })
}

test('one friend may contribute to a collection, expired links stop accepting joins', async (t) => {
  let now = Math.floor(Date.now() / 1000)
  const creator = Keypair.random().publicKey()
  const store = createStore(
    { async recipientCheck() {} },
    ':memory:',
    () => now,
  )
  t.after(() => store.close())
  const base = {
    action: 'personal',
    creator,
    merchant: creator,
    reference: 'Gift',
    requestId: key(),
    minutes: 15,
    total: '1',
    seller: 'Organizer',
    title: 'Gift',
  }
  const { id, leader } = await store.handle(base)
  const { invites } = await store.handle({
    action: 'allocate',
    id,
    token: leader,
    shares: [{ name: 'Sam', amount: '1' }],
  })
  assert.equal(invites.length, 1)
  now += 901
  assert.equal(
    (await store.handle({ action: 'get', id, token: leader })).status,
    'expired',
  )
  await assert.rejects(
    store.handle({
      action: 'join',
      id,
      token: invites[0],
      address: Keypair.random().publicKey(),
      asset: 'USDC',
      cap: '1',
    }),
  )
  const other = Keypair.random().publicKey()
  await assert.rejects(
    store.handle({
      ...base,
      merchant: other,
      total: '0.0000001',
      requestId: key(),
      reference: 'Tiny',
    }),
    /two contributors/,
  )
  const { runWithNetworkMode } = await import('../service/network.mjs')
  await assert.rejects(
    runWithNetworkMode('mainnet', () => store.handle(base)),
    /Testnet-only/,
  )
})

test('recipient can receive without a merchant signer, but memo, capacity and authorization restrictions apply', async (t) => {
  const destination = Keypair.random().publicKey()
  const { getNetwork } = await import('../service/network.mjs')
  const credit = {
    asset_code: 'USDC',
    asset_issuer: getNetwork().usdcIssuer,
    is_authorized: true,
    balance: '4',
    limit: '10',
    buying_liabilities: '1',
    selling_liabilities: '0',
  }
  const a = {
    account_id: destination,
    balances: [credit],
    signers: [],
    data: {},
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json(a))
  await stellar.recipientCheck(destination, '5')
  await assert.rejects(stellar.merchantCheck(destination, '5'))
  await assert.rejects(
    stellar.recipientCheck(destination, '5.0000001'),
    /full amount/,
  )
  credit.is_authorized = false
  await assert.rejects(stellar.recipientCheck(destination, '1'), /trustline/)
  credit.is_authorized = true
  a.data['config.memo_required'] = 'MQ=='
  await assert.rejects(stellar.recipientCheck(destination, '1'), /memo/)
})
