import { reviewRefund } from '../app/refund-review.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Keypair, TransactionBuilder, Networks } from '@stellar/stellar-sdk'
import { refundPlan, refundUnits } from '../prototype/refund-plan.mjs'
import { createStore } from '../service/store.mjs'
import { createGateway } from '../service/gateway.mjs'
import { getNetwork } from '../service/network.mjs'
import * as stellar from '../service/stellar.mjs'

test('refund rounding always reconciles, preserves caps and deterministic ties', () => {
  const shares = [{ amount: '1' }, { amount: '1' }, { amount: '1' }]
  assert.deepEqual(refundPlan(shares, '1'), [
    '0.3333334',
    '0.3333333',
    '0.3333333',
  ])
  shares[0].refunded = '1'
  for (let i = 1n; i < 100n; i++) {
    const values = refundPlan(shares, '0.' + String(i).padStart(7, '0')).map(
      refundUnits,
    )
    assert.equal(values[0], 0n)
    assert.equal(values[1] + values[2], i)
  }
  for (const bad of ['2.0000001', '0', '1e7', '0.00000001', '-1'])
    assert.throws(() => refundPlan(shares, bad))
})

test('seller-only refund from an actual signed order, competing submissions, restart and final refund', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'refund-'))
  const file = join(dir, 'crew.sqlite')
  let time = Math.floor(Date.now() / 1000)
  const now = () => time
  // Keep the provider clock in sync with the simulated store across second boundaries.
  t.mock.method(Date, 'now', () => time * 1000)
  let store = createStore(stellar, file, now)
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const seller = Keypair.random()
  const payers = [Keypair.random(), Keypair.random()]
  const merchant = seller.publicKey()
  const origin = 'https://example.org'
  const sessions = new Map()
  const run = (...args) => createGateway(store, Date.now, sessions)(...args)
  const prove = async (intent, k) => {
    const signer = k.publicKey()
    const {
      body: { message, nonce },
    } = await run({ action: 'challenge', intent, signer }, origin)
    return run(
      {
        ...intent,
        proof: {
          nonce,
          signer,
          signature: Buffer.from(k.signMessage(message)).toString('base64'),
        },
      },
      origin,
    )
  }
  const asset = {
    asset_code: 'USDC',
    asset_type: 'credit_alphanum4',
    asset_issuer: getNetwork().usdcIssuer,
  }
  const sent = [],
    receipts = new Map(),
    ops = new Map()
  const page = (records) => ({ _embedded: { records } })
  let delayed = false,
    blocked = false,
    memo = false,
    limited = false,
    sequence = 3
  const parse = (s) => TransactionBuilder.fromXDR(s, Networks.TESTNET)
  function include(signed) {
    const tx = parse(signed),
      hash = Buffer.from(tx.hash()).toString('hex')
    if (tx.source === merchant) sequence++
    receipts.set(hash, {
      hash,
      ledger: 100 + receipts.size,
      envelope_xdr: signed,
      source_account: tx.source,
      source_account_sequence: tx.sequence,
      successful: true,
      fee_charged: '200',
      // Two successful classic payment operations.
      result_xdr:
        'AAAAAAAAAMgAAAAAAAAAAgAAAAAAAAABAAAAAAAAAAAAAAABAAAAAAAAAAA=',
    })
    ops.set(
      hash,
      page(
        tx.operations.map((op) => ({
          ...asset,
          transaction_hash: hash,
          transaction_successful: true,
          source_account: op.source,
          from: op.source,
          to: op.destination,
          type: 'payment',
          amount: op.amount,
        })),
      ),
    )
  }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const { origin, pathname } = new URL(url)
    assert.equal(origin, 'https://horizon-testnet.stellar.org')
    const [, where, id, sub] = pathname.split('/')
    if (where === 'accounts')
      return Response.json(
        {
          account_id: id,
          data:
            memo && id === payers[1].publicKey()
              ? { 'config.memo_required': 'MQ==' }
              : {},
          sequence: String(id === merchant ? sequence : 3),
          signers: [{ key: id, type: 'ed25519_public_key', weight: 1 }],
          thresholds: { low_threshold: 1, med_threshold: 1 },
          subentry_count: 1,
          num_sponsoring: 0,
          num_sponsored: 0,
          balances: [
            { asset_type: 'native', balance: '10', selling_liabilities: '0' },
            {
              ...asset,
              is_authorized: !(blocked && id === payers[0].publicKey()),
              limit: limited && id === payers[1].publicKey() ? '15' : '100',
              balance: '15',
              buying_liabilities: '0',
              selling_liabilities: '0',
            },
          ],
        },
        { headers: { 'latest-ledger': '210' } },
      )
    if (where === 'ledgers')
      return Response.json(
        page([
          {
            sequence: 209,
            closed_at: new Date(time * 1000).toISOString(),
            base_reserve_in_stroops: 5000000,
            base_fee_in_stroops: 100,
          },
        ]),
      )
    assert.equal(where, 'transactions')
    if (opts.method === 'POST') {
      const signed = opts.body.get('tx')
      sent.push(signed)
      if (!delayed) include(signed)
      return new Response(null, { status: 504 })
    }
    return receipts.has(id)
      ? Response.json((sub ? ops : receipts).get(id))
      : new Response(null, { status: 404 })
  })
  const reference = 'refund-1'
  const {
    body: { id, admin: token },
    cookie,
  } = await prove(
    {
      action: 'issue',
      merchant,
      reference,
      seller: 'Crew',
      title: 'Pair',
      total: '10',
      minutes: 15,
      requestId: 'a'.repeat(32),
    },
    seller,
  )
  const admin = async (action = 'get', extra = {}) =>
    (await run({ action, id, token, ...extra }, origin, cookie)).body
  const { leader } = await admin()
  const shares = [
    { amount: '4', name: 'Ada' },
    { amount: '6', name: 'Tobi' },
  ]
  const {
    body: { invites },
  } = await run({ action: 'allocate', id, token: leader, shares }, origin)
  const prepare = (v, amount) =>
    admin('prepareRefund', { amount, revision: v.revision })
  await assert.rejects(prepare(await admin(), '1'), /confirmed/)
  for (const [i, k] of payers.entries())
    await prove(
      {
        action: 'join',
        id,
        token: invites[i],
        merchant,
        attempt: 1,
        reference,
        amount: shares[i].amount,
        asset: 'USDC',
        cap: shares[i].amount,
        feePayer: i === 0,
        feeStroops: i === 0 ? 200 : 0,
        address: k.publicKey(),
      },
      k,
    )
  await run(
    { action: 'start', id, token: leader, revision: (await admin()).revision },
    origin,
  )
  const sign = (unsigned, k) => {
    const tx = parse(unsigned)
    tx.sign(k)
    return tx.toXDR()
  }
  for (const [i, k] of payers.entries()) {
    const { body: v } = await run(
      { action: 'get', id, token: invites[i] },
      origin,
    )
    await run(
      { action: 'sign', id, token: invites[i], signed: sign(v.unsigned, k) },
      origin,
    )
  }
  const paid = await admin()
  assert.equal(paid.status, 'settled')
  await assert.rejects(
    run({ action: 'prepareRefund', id, token }, origin),
    /Unlock/,
  )
  await assert.rejects(admin('prepareRefund', { token: leader }), /Unlock/)
  await assert.rejects(prepare(paid, '11'), /remaining/)
  receipts.get(paid.hash).successful = false
  await assert.rejects(prepare(paid, '2'))
  receipts.get(paid.hash).successful = true
  blocked = true
  await assert.rejects(prepare(paid, '2'), /Ada.*trustline/)
  blocked = false
  memo = true
  await assert.rejects(prepare(paid, '2'), /Tobi.*memo/)
  memo = false
  limited = true
  await assert.rejects(prepare(paid, '2'), /Tobi.*receiving limit/)
  limited = false
  assert.equal(sent.length, 1)
  const prepared = await prepare(paid, '2')
  const plan = prepared.refund
  assert.equal((await reviewRefund(prepared, time)).toXDR(), plan.unsigned)
  assert.deepEqual(plan.amounts, ['0.8000000', '1.2000000'])
  const buyerView = (
    await run({ action: 'get', id, token: invites[0] }, origin)
  ).body
  assert.equal(buyerView.refund.unsigned, undefined)
  assert.equal(buyerView.refund.amounts, undefined)
  const submit = (r, k = seller) =>
    admin('submitRefund', { hash: r.hash, signed: sign(r.unsigned, k) })
  await assert.rejects(submit(plan, payers[0]), /signature/)
  delayed = true
  const results = await Promise.allSettled([submit(plan), submit(plan)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(sent.length, 2)
  assert.equal(parse(sent[1]).signatures.length, 1)
  assert.equal((await admin()).refund.status, 'pending')
  store.close()
  store = createStore(stellar, file, now)
  await assert.rejects(prepare(await admin(), '3'), /Wait/)
  include(sent[1])
  receipts.get(plan.hash).envelope_xdr = sent[0]
  time += 50
  await store.sweep()
  assert.equal((await admin()).refund.status, 'pending')
  const receipt = receipts.get(plan.hash)
  receipt.envelope_xdr = sent[1]
  // Conflicting provider evidence must not reopen the refund allowance.
  const success = receipt.result_xdr
  const failed = Buffer.from(success, 'base64')
  failed.writeInt32BE(-1, 8) // tx_failed
  failed.writeInt32BE(-2, failed.length - 8) // payment_underfunded
  for (const [flag, result] of [
    [false, success],
    [true, failed.toString('base64')],
    [false, 'bogus'],
  ]) {
    receipt.successful = flag
    receipt.result_xdr = result
    time += 50
    await store.sweep()
    assert.equal((await admin()).refund.status, 'pending')
    await assert.rejects(prepare(await admin(), '10'), /Wait/)
  }
  receipt.successful = true
  receipt.result_xdr = success
  time += 50
  await store.sweep()
  const partial = await admin()
  assert.equal(partial.refunded, '2.0000000')
  assert.equal(partial.hash, paid.hash)
  assert.equal(partial.shares[0].refunded, '0.8000000')
  await assert.rejects(submit(plan), /ready/)
  await assert.rejects(prepare(partial, '9'), /remaining/)
  const abandoned = await prepare(partial, '8')
  time = abandoned.refund.maxTime + 1
  await store.sweep()
  const expired = await admin()
  assert.equal(expired.refund.status, 'expired')
  const final = await prepare(expired, '8')
  assert.equal((await reviewRefund(final, time)).toXDR(), final.refund.unsigned)
  await assert.rejects(submit(abandoned.refund), /ready/)
  // Simulate an externally submitted signature after the browser's request was lost.
  include(sign(final.refund.unsigned, seller))
  time = final.refund.maxTime + 1
  await store.sweep()
  const full = await admin()
  assert.equal(full.refunded, '10.0000000')
  assert.equal(full.status, 'settled')
  assert.equal(store.summary(merchant).awaitingDelivery, 0)
  assert.equal(store.history(merchant)[0].refunded, full.refunded)
  assert.equal(store.activity(payers[0].publicKey())[0].myRefunded, '4.0000000')
  await assert.rejects(
    store.handle({ action: 'deliver', id, token, attempt: 1 }),
    /confirmed/,
  )
  assert.equal(full.refundHistory.length, 2)
  assert.equal(full.shares[1].refunded, '6.0000000')
  await assert.rejects(prepare(full, '0.0000001'), /remaining/)
  assert.equal(sent.length, 2)
})

test('payment outcomes require matching fee-bump result, operation count and inner hash', async () => {
  const { paymentOutcome } = await import('../service/payment-outcome.mjs')
  const paid = { op_inner: { payment: 'success' } }
  const rejected = { op_inner: { payment: 'underfunded' } }
  const failed = { tx_failed: [paid, rejected] }
  const success = { tx_success: [paid, paid] }
  const status = (result, bump = false) =>
    paymentOutcome(result, 'inner', bump, 2)
  assert.equal(status(failed), 'failed')
  assert.equal(status('tx_insufficient_balance'), 'failed')
  assert.equal(status({ tx_failed: [paid, paid] }), null)
  assert.equal(status({ tx_success: [paid] }), null)
  const bump = (result, ok, transaction_hash = 'inner') => ({
    [ok ? 'tx_fee_bump_inner_success' : 'tx_fee_bump_inner_failed']: {
      transaction_hash,
      result: { result },
    },
  })
  assert.equal(status(bump(success, true), true), 'settled')
  assert.equal(status(bump(failed, false), true), 'failed')
  assert.equal(status(bump(success, false), true), null)
  assert.equal(status(bump(failed, true), true), null)
  assert.equal(status(bump(success, true, 'other'), true), null)
  assert.equal(status(success, true), null)
  assert.equal(status(bump(success, true)), null)
})
