import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import {
  build,
  merchantCheck,
  payerCheck,
  preflight,
  quote,
  reconcile,
  submit,
} from '../service/stellar.mjs'
import { combine } from '../prototype/signatures.mjs'

const issuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'
const [alice, bob] = Array.from({ length: 2 }, () => Keypair.random())
const [A, B] = [alice, bob].map((k) => k.publicKey())
const M = 'GCGVZWJLOSJL7GWP3RFVSAIRBBSUGBSHGEM74LAOM6YFX65BPEFQMYJQ'
const credit = {
  asset_type: 'credit_alphanum4',
  asset_code: 'USDC',
  asset_issuer: issuer,
}
const view = () => ({
  merchant: M,
  expires: Math.floor(Date.now() / 1000) + 600,
  total: '10',
  shares: [
    { address: A, asset: 'USDC', amount: '4', cap: '4' },
    { address: B, asset: 'XLM', amount: '6', cap: '13' },
  ],
})
const parse = (x) => TransactionBuilder.fromXDR(x, Networks.TESTNET)
function stub(t) {
  const accounts = {}
  for (const id of [A, B, M])
    accounts[id] = {
      account_id: id,
      sequence: '123',
      signers: [{ key: id, type: 'ed25519_public_key', weight: 1 }],
      thresholds: { low_threshold: 1, med_threshold: 1 },
      subentry_count: 1,
      num_sponsoring: 0,
      num_sponsored: 0,
      balances: [
        { asset_type: 'native', balance: '25', selling_liabilities: '0' },
        {
          ...credit,
          limit: '100',
          balance: id === M ? '0' : '4',
          selling_liabilities: '0',
          buying_liabilities: '0',
          is_authorized: true,
        },
      ],
    }
  const env = {
    accounts,
    price: '12',
    intermediate: [],
    receipt: null,
    ops: [],
    sent: [],
  }
  const page = (records) => ({ _embedded: { records } })
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const { origin, pathname, searchParams: q } = new URL(url)
    assert.equal(origin, 'https://horizon-testnet.stellar.org')
    const id = pathname.split('/')[2]
    const reply = (data) =>
      data ? Response.json(data) : new Response(null, { status: 404 })
    switch (pathname.split('/')[1]) {
      case 'accounts':
        return reply(accounts[id])
      case 'ledgers':
        return reply(
          page([
            { base_reserve_in_stroops: 5000000, base_fee_in_stroops: 100 },
          ]),
        )
      case 'paths':
        return reply(
          page([
            {
              path: env.intermediate,
              source_amount: env.price,
              source_asset_type: 'native',
              destination_asset_code: 'USDC',
              destination_asset_issuer: issuer,
              destination_amount: q.get('destination_amount'),
            },
          ]),
        )
      case 'transactions':
        if (opts.method === 'POST') {
          env.sent.push(opts.body.get('tx'))
          return new Response(null, { status: 504 })
        }
        return reply(
          pathname.endsWith('/operations') ? page(env.ops) : env.receipt,
        )
      default:
        throw Error('Unknown Horizon endpoint')
    }
  })
  return env
}
test('provider uses the selected maximum and exact output, with first buyer paying the network fee', async (t) => {
  const env = stub(t),
    order = view()
  const frozen = await build(order)
  const tx = parse(frozen.unsigned)
  assert.equal(tx.fee, '200')
  assert.equal(tx.source, A)
  assert.equal(tx.sequence, '124')
  assert.equal(tx.operations[1].source, B)
  assert.equal(tx.operations[1].sendMax, '13.0000000')
  assert.equal(tx.operations[1].destAmount, '6.0000000')
  assert.equal(tx.operations[0].asset.issuer, issuer)
  await preflight({ ...order, ...frozen })
  env.accounts[A].sequence = '124'
  await assert.rejects(preflight({ ...order, ...frozen }), /sequence/)
})
test('merchant trustline requires exact issuer, authorization, available capacity and no memo requirement', async (t) => {
  const { accounts } = stub(t)
  const m = accounts[M],
    line = m.balances[1]
  await merchantCheck(M, '10')
  line.asset_issuer = B
  await assert.rejects(merchantCheck(M, '10'), /trustline/)
  line.asset_issuer = issuer
  line.is_authorized = false
  await assert.rejects(merchantCheck(M, '10'), /trustline/)
  line.is_authorized = true
  line.buying_liabilities = '90.0000001'
  await assert.rejects(merchantCheck(M, '10'), /full amount/)
  line.buying_liabilities = '0'
  m.data = { 'config.memo_required': 'MQ==' }
  await assert.rejects(merchantCheck(M, '10'), /memo/)
})
test('preflight fails closed for inadequate reserves, unsupported routes and slippage', async (t) => {
  const env = stub(t),
    order = view()
  env.accounts[A].balances[0].balance = '1.5000199'
  await assert.rejects(build(order), /reserves/)
  env.accounts[A].balances[0].balance = '1.5000200'
  env.price = '13.0000001'
  await assert.rejects(build(order), /limit/)
  env.intermediate = [credit]
  await assert.rejects(quote('6'), /No direct/)
  await assert.rejects(quote('0.00000001'))
})
test('multiple XLM routes are checked against cumulative usage', async (t) => {
  const env = stub(t),
    order = view()
  Object.assign(order.shares[0], { asset: 'XLM', cap: '13' })
  await assert.rejects(build(order), /group conversion/)
  assert.equal(env.sent.length, 0)
})
test('a timeout or absent receipt cannot settle an order, changed amounts and false ledger IDs fail closed', async (t) => {
  const env = stub(t),
    v = view()
  Object.assign(v, await build(v))
  const signed = {}
  for (const k of [alice, bob]) {
    const tx = parse(v.unsigned)
    tx.sign(k)
    signed[k.publicKey()] = tx.toXDR()
  }
  const envelope = combine(v.unsigned, v.hash, signed)
  await assert.rejects(submit(envelope), /ledger/)
  assert.deepEqual(env.sent, [envelope])
  assert.equal(await reconcile(v), null)
  // Structural txSuccess fixture from the public USD test in ledger 6370077.
  env.receipt = {
    hash: v.hash,
    envelope_xdr: envelope,
    source_account: A,
    source_account_sequence: '124',
    ledger: 123,
    fee_charged: '200',
    successful: true,
    result_xdr:
      'AAAAAAAAAMgAAAAAAAAAAgAAAAAAAAABAAAAAAAAAAAAAAACAAAAAAAAAAEAAAACTNH23vuiN+7Lxf7+JZ+J68S17dSRFr61U2xANPxI1j8AAAABVVNEQwAAAABCPn0F8uyvv+wZKyFaPxvpau242OcCVKvjQT4CB95WsgAAAAADk4cAAAAAAAAAAAABpUfbAAAAAI1c2St0kr+az9xLWQERCGVDBkcxGf4sDmewW/uheQsGAAAAAVVTREMAAAAAQj59BfLsr7/sGSshWj8b6WrtuNjnAlSr40E+AgfeVrIAAAAAA5OHAAAAAAA=',
  }
  const common = {
    ...credit,
    transaction_hash: v.hash,
    transaction_successful: true,
    to: M,
  }
  env.ops = [
    { ...common, type: 'payment', source_account: A, from: A, amount: '4' },
    {
      ...common,
      type: 'path_payment_strict_receive',
      source_account: B,
      from: B,
      amount: '6',
      source_asset_type: 'native',
      source_amount: '2.7609051',
      source_max: '13',
      path: [],
    },
  ]
  assert.deepEqual(await reconcile(v), {
    status: 'settled',
    ledger: 123,
    spent: ['4', '2.7609051'],
    fee: '200',
  })
  env.ops[1].source_amount = '2.7609050'
  await assert.rejects(reconcile(v))
  env.ops[1].source_amount = '2.7609051'
  env.ops[1].amount = '5.99'
  await assert.rejects(reconcile(v))
  env.ops[1].amount = '6'
  env.receipt.hash = 'a'.repeat(64)
  await assert.rejects(reconcile(v))
})

test('Join checks the individual wallet, not any still-unfilled slot, with fee and asset-specific readiness', async (t) => {
  const env = stub(t)
  const first = view()
  first.shares[1] = { amount: '6' }
  await payerCheck(first, 0)
  const second = view()
  second.shares[0] = { amount: '4' }
  env.accounts[B].balances.pop()
  await payerCheck(second, 1)
  env.accounts[A].balances[1].is_authorized = false
  await assert.rejects(payerCheck(first, 0), {
    payer: 0,
    retryable: false,
    message: /trustline/,
  })
  env.accounts[A].balances[1].is_authorized = true
  env.accounts[A].balances[1].balance = '3.9999999'
  await assert.rejects(payerCheck(first, 0), { payer: 0, message: /USDC/ })
  env.accounts[A].balances[1].balance = '4'
  env.accounts[A].balances[0].balance = '1.5000199'
  await assert.rejects(payerCheck(first, 0), { payer: 0, message: /reserves/ })
  env.accounts[A].balances[0].balance = '1.5000200'
  await payerCheck(first, 0)
  env.price = '13.0000001'
  await assert.rejects(payerCheck(second, 1), {
    payer: 1,
    message: /XLM limit/,
  })
  env.price = '12'
  env.accounts[B].balances[0].balance = '14.4999999'
  await assert.rejects(payerCheck(second, 1), { payer: 1, message: /reserves/ })
  assert.equal(env.sent.length, 0)
})

test('Readiness rejects additional signers and identifies the responsible party without exposing balances', async (t) => {
  const env = stub(t)
  const order = view()
  env.accounts[A].signers.push({
    key: B,
    type: 'ed25519_public_key',
    weight: 1,
  })
  await assert.rejects(payerCheck(order, 0), {
    payer: 0,
    retryable: false,
    message: /master key/,
  })
  await assert.rejects(build(order), {
    payer: 0,
    retryable: false,
    message: /master key/,
  })
  env.accounts[A].signers.pop()
  env.accounts[M].signers[0].weight = 0
  await assert.rejects(merchantCheck(M, '10'), {
    merchant: true,
    retryable: false,
    message: /master key/,
  })
  env.accounts[M].signers[0].weight = 1
  env.price = '13.01'
  await assert.rejects(build(order), {
    payer: 1,
    retryable: false,
    message: /limit/,
  })
})
test('Transient testnet outage during a final check can be retried without assigning fault', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(null, { status: 503 }),
  )
  const transient = (e) =>
    e.retryable === true && e.payer === undefined && e.merchant === undefined
  await assert.rejects(payerCheck(view(), 0), transient)
  await assert.rejects(preflight(view()), transient)
  await assert.rejects(merchantCheck(M, '10'), transient)
})

test('A missing receipt needs a post-expiry ledger and a fresh unchanged source sequence to close unpaid', async (t) => {
  stub(t)
  const v = view()
  Object.assign(v, await build(v))
  const closed = v.maxTime + 20
  t.mock.method(Date, 'now', () => closed * 1000)
  let sequence = '123',
    header = '456',
    closedAt = v.maxTime,
    account = A
  t.mock.method(globalThis, 'fetch', async (url) => {
    const p = new URL(url).pathname
    if (p.startsWith('/transactions/'))
      return new Response(null, { status: 404 })
    if (p.startsWith('/accounts/'))
      return Response.json(
        { account_id: account, sequence },
        { headers: { 'latest-ledger': header } },
      )
    if (p === '/ledgers')
      return Response.json({
        _embedded: {
          records: [
            {
              sequence: 456,
              closed_at: new Date(closedAt * 1000).toISOString(),
            },
          ],
        },
      })
    throw Error('unexpected')
  })
  assert.equal(await reconcile(v), null)
  closedAt++
  header = '455'
  assert.equal(await reconcile(v), null)
  header = '456'
  sequence = '124'
  assert.equal(await reconcile(v), null)
  sequence = '123'
  account = B
  assert.equal(await reconcile(v), null)
  account = A
  assert.deepEqual(await reconcile(v), {
    status: 'unpaid',
    hash: v.hash,
    checkedLedger: 456,
    closedAt,
  })
  assert.equal(await reconcile({ ...v, hash: 'b'.repeat(64) }), null)
})
