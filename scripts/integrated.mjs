// Read-only by default. --live creates new disposable wallets and moves TESTNET assets only.
// No browser, user wallet, private-key input, or exported signed envelopes.
import {
  Account,
  Asset,
  Networks,
  Keypair,
  Horizon,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import { setTimeout as pause } from 'node:timers/promises'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as provider from '../service/stellar.mjs'
import { createStore } from '../service/store.mjs'

const endpoint = 'https://horizon-testnet.stellar.org'
const h = new Horizon.Server(endpoint, { timeout: 17000 })
const usd = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
)
const networkPassphrase = Networks.TESTNET
const digest = (t) => Buffer.from(t.hash()).toString('hex')
const read = async (path) => {
  const response = await fetch(endpoint + path, {
    signal: AbortSignal.timeout(15000),
  })
  assert(
    response.ok,
    'Testnet record unavailable. Check Horizon availability and retention.',
  )
  return response.json()
}
async function verify(e) {
  assert.equal(e.network, 'TESTNET')
  assert.equal(e.asset, usd.toString())
  assert.match(e.hash, /^[a-f0-9]{64}$/)
  assert.match(e.setup, /^[a-f0-9]{64}$/)
  const [seed, r, page] = await Promise.all([
    read('/transactions/' + e.setup),
    read('/transactions/' + e.hash),
    read('/transactions/' + e.hash + '/operations'),
  ])
  const [direct, route] = page._embedded.records
  assert(
    seed.successful &&
      seed.ledger < r.ledger &&
      seed.source_account === e.direct,
  )
  const tx = TransactionBuilder.fromXDR(r.envelope_xdr, networkPassphrase)
  assert.equal(digest(tx), e.hash)
  assert.equal(tx.signatures.length, 2)
  for (const wallet of [e.direct, e.routed]) {
    assert(
      tx.signatures.some((s) =>
        Keypair.fromPublicKey(wallet).verify(tx.hash(), s.signature.value),
      ),
    )
  }
  tx.signatures.length = 0
  const maxTime = Number(tx.timeBounds.maxTime)
  const view = {
    hash: e.hash,
    unsigned: tx.toXDR(),
    merchant: e.merchant,
    total: '10',
    maxTime,
    expires: maxTime,
    shares: [
      { address: e.direct, asset: 'USDC', amount: '4' },
      { address: e.routed, asset: 'XLM', amount: '6', cap: e.cap },
    ],
  }
  const proof = await provider.reconcile(view)
  assert.deepEqual(proof, { status: 'settled', ledger: e.ledger, fee: e.fee })
  assert.equal(direct.amount, '4.0000000')
  assert.equal(route.amount, '6.0000000')
  assert.equal(route.source_amount, e.spent)
  assert.equal(r.created_at, e.closed)
  console.log('Verified testnet checkout', proof, e.hash)
}
async function live() {
  const [a, b, m] = Array.from({ length: 3 }, () => Keypair.random())
  const [A, B, M] = [a, b, m].map((k) => k.publicKey())
  const f = await fetch('https://friendbot.stellar.org/?addr=' + A, {
    signal: AbortSignal.timeout(40000),
  })
  assert(f.ok, 'Friendbot unavailable')
  const seed = new TransactionBuilder(await h.loadAccount(A), {
    fee: '100',
    networkPassphrase,
  })
  for (const destination of [B, M])
    seed.addOperation(
      Operation.createAccount({ destination, startingBalance: '90' }),
    )
  for (const source of [A, M])
    seed.addOperation(Operation.changeTrust({ source, asset: usd }))
  seed.addOperation(
    Operation.pathPaymentStrictReceive({
      source: A,
      destination: A,
      destAsset: usd,
      destAmount: '4',
      sendAsset: Asset.native(),
      sendMax: '10',
      path: [],
    }),
  )
  const tx = seed.setTimeout(120).build()
  tx.sign(a, m)
  console.log('Setup hash', digest(tx))
  await h.submitTransaction(tx, { skipMemoRequiredCheck: true })
  const balance = async () =>
    (await h.loadAccount(M)).balances.find(
      (x) => x.asset_code === usd.code && x.asset_issuer === usd.issuer,
    ).balance
  const before = await balance()
  assert.equal(before, '0.0000000')
  const db = createStore(provider, ':memory:')
  try {
    const { id, admin, invites } = await db.handle({
      action: 'create',
      merchant: M,
      title: 'Testnet provider check',
      total: '10',
      minutes: 15,
      shares: [
        { name: 'A', amount: '4' },
        { name: 'B', amount: '6' },
      ],
    })
    const call = (i, action, args = {}) =>
      db.handle({ id, token: i === -1 ? admin : invites[i], action, ...args })
    await call(0, 'join', { address: A, asset: 'USDC' })
    const quote = await provider.quote('6')
    const scaled = (BigInt(quote.replace('.', '')) * 110n) / 100n
    assert(scaled <= 100000000n, 'Test budget exceeded')
    const cap =
      String(scaled / 10000000n) +
      '.' +
      String(scaled % 10000000n).padStart(7, '0')
    const v = await call(1, 'join', { address: B, asset: 'XLM', cap })
    console.log('Checkout hash', v.hash)
    const e = {
      network: 'TESTNET',
      asset: usd.toString(),
      setup: digest(tx),
      hash: v.hash,
      merchant: M,
      direct: A,
      routed: B,
      quote,
      cap,
      before,
    }
    const out = new URL(
      '../evidence/integrated-' + v.hash + '.json',
      import.meta.url,
    )
    const save = () =>
      writeFileSync(out, JSON.stringify(e, null, 2) + '\n', { flush: true })
    save()
    for (const [i, k] of [a, b].entries()) {
      const one = TransactionBuilder.fromXDR(v.unsigned, networkPassphrase)
      one.sign(k)
      const reply = await call(i, 'sign', { signed: one.toXDR() })
      console.log('Signature', i + 1, reply.status)
    }
    let status
    for (let i = 0; i < 8; i++) {
      status = await call(-1, 'get')
      if (['settled', 'failed'].includes(status.status)) break
      await pause(5500)
    }
    assert.equal(
      status.status,
      'settled',
      'Check the same hash. Never infer failure from a timeout.',
    )
    const r = await read('/transactions/' + v.hash)
    const ops = await read('/transactions/' + v.hash + '/operations')
    Object.assign(e, {
      ledger: status.ledger,
      fee: status.fee,
      closed: r.created_at,
      spent: ops._embedded.records[1].source_amount,
      after: await balance(),
    })
    save()
    assert.equal(e.after, '10.0000000')
    return e
  } finally {
    db.close()
  }
}
try {
  const e =
    process.argv[2] === '--live'
      ? await live()
      : JSON.parse(
          readFileSync(new URL('../evidence/integrated.json', import.meta.url)),
        )
  await verify(e)
  if (process.argv[2] !== '--live')
    await verify(
      JSON.parse(
        readFileSync(new URL('../evidence/browser.json', import.meta.url)),
      ),
    )
} catch (e) {
  console.error(e.publicMessage || e.message)
  process.exitCode = 1
}
