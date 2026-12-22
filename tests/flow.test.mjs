import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import { createStore } from '../service/store.mjs'

// Test signers are generated here only. Synthetic ledger responses exercise the
// store independently of the network and never enter the UI or persisted demo.
const net = Networks.TESTNET
const asset = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
)
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'crew-flow-'))
  const file = join(dir, 'test.db')
  let time = Math.floor(Date.now() / 1000)
  const tick = (seconds) => {
    time += seconds
  }
  const provider = {
    count: 0,
    proof: null,
    async build(o) {
      const maxTime = Math.min(o.expires, time + 100)
      const builder = new TransactionBuilder(
        new Account(o.shares[0].address, '123'),
        {
          fee: '100',
          networkPassphrase: net,
          timebounds: { minTime: 0, maxTime },
        },
      )
      o.shares.forEach((s) => {
        const parties = { source: s.address, destination: o.merchant }
        builder.addOperation(
          s.asset === 'USDC'
            ? Operation.payment({ ...parties, asset, amount: s.amount })
            : Operation.pathPaymentStrictReceive({
                ...parties,
                sendAsset: Asset.native(),
                sendMax: s.cap,
                destAsset: asset,
                destAmount: s.amount,
                path: [],
              }),
        )
      })
      const tx = builder.build()
      return {
        unsigned: tx.toXDR(),
        hash: Buffer.from(tx.hash()).toString('hex'),
        maxTime,
      }
    },
    async preflight() {},
    async submit(envelope) {
      this.count++
      this.received = envelope
      throw new Error('timeout')
    },
    async reconcile() {
      return this.proof
    },
  }
  const start = () => createStore(provider, file, () => time)
  let store = start()
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const keys = Array.from({ length: 5 }, () => Keypair.random())
  const payload = {
    action: 'create',
    minutes: 15,
    title: 'Pair pass',
    total: '10',
    merchant: Keypair.random().publicKey(),
    shares: [
      { name: 'Ada', amount: '4' },
      { name: 'Tobi', amount: '6' },
    ],
  }
  const create = async (patch = {}) => {
    const { id, admin, invites } = await store.handle({ ...payload, ...patch })
    const call = (i, action = 'get', extra = {}) =>
      store.handle({
        id,
        token: i === -1 ? admin : invites[i],
        action,
        ...extra,
      })
    const join = (i, extra = {}) =>
      call(i, 'join', {
        asset: i === 1 ? 'XLM' : 'USDC',
        cap: '15',
        address: keys[i].publicKey(),
        ...extra,
      })
    const sign = (i, v, key = keys[i]) => {
      const tx = TransactionBuilder.fromXDR(v.unsigned, net)
      tx.sign(key)
      return call(i, 'sign', { signed: tx.toXDR() })
    }
    return { id, admin, invites, call, join, sign }
  }
  return {
    create,
    keys,
    provider,
    tick,
    file,
    restart: () => {
      store.close()
      store = start()
    },
  }
}
test('Rejects incorrect ticket allocation, excess precision and invalid roles', async (t) => {
  const { create, keys } = fixture(t)
  await assert.rejects(create({ total: '10.0000001' }), /add up/)
  await assert.rejects(create({ total: '10.00000000' }), /decimal/)
  await assert.rejects(create({ minutes: 0 }), /expiry/)
  await assert.rejects(create({ merchant: 'not an address' }), /Stellar/)
  const { call, join, invites } = await create()
  const other = await create()
  assert.deepEqual((await call(-1)).invites, invites)
  assert.equal((await call(0)).invites, undefined)
  await assert.rejects(call(0, 'get', { token: other.admin }), /invalid/)
  await assert.rejects(call(0, 'cancel'), /merchant/)
  await assert.rejects(call(-1, 'join'), /invitation/)
  await join(0)
  await assert.rejects(join(1, { cap: '0' }), /positive/)
  await assert.rejects(join(1, { address: keys[0].publicKey() }), /different/)
  assert.equal((await call(-1, 'cancel')).status, 'cancelled')
  await assert.rejects(join(1), /edits/)
})
test('A frozen body is immutable. Wrong wallet, replay and duplicate submission are rejected', async (t) => {
  const { create, provider, tick, keys, file, restart } = fixture(t)
  const { call, join, sign } = await create()
  await join(0)
  const v = await join(1)
  assert.equal(v.status, 'signing')
  assert.equal((await call(0)).unsigned, v.unsigned)
  await assert.rejects(join(1, { cap: '100' }), /edits/)
  await assert.rejects(sign(0, v, keys[1]), /Invalid signature/)
  const first = await sign(1, v)
  assert.equal(first.shares[1].signed, true)
  assert(!JSON.stringify(first).includes('sigs'))
  await assert.rejects(sign(1, v), /already/)
  const both = await Promise.allSettled([sign(0, v), sign(0, v)])
  assert.equal(both.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal(provider.count, 1)
  const tx = TransactionBuilder.fromXDR(provider.received, net)
  assert.equal(Buffer.from(tx.hash()).toString('hex'), v.hash)
  assert.equal(tx.signatures.length, 2)
  restart()
  tick(105)
  assert.equal((await call(-1)).status, 'pending')
  await assert.rejects(call(-1, 'cancel'), /cannot|no longer/)
  provider.proof = { status: 'settled', fee: '200', ledger: 123 }
  tick(6)
  assert.equal((await call(0)).status, 'settled')
  assert.equal((await call(-1)).ledger, 123)
  assert.equal(provider.count, 1)
  const db = new DatabaseSync(file)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM crew_outbox').get().n, 1)
  db.close()
})
test('Two competing freezes cannot change the signing version or reuse the source', async (t) => {
  const { create, provider } = fixture(t)
  const x = await create(),
    y = await create()
  await x.join(0)
  const outcomes = await Promise.allSettled([
    x.join(1),
    x.join(1, { cap: '16' }),
  ])
  assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1)
  await y.join(0)
  await assert.rejects(y.join(1, { cap: '16' }), /fee payer/)
  assert.equal(provider.count, 0)
})
test('Cancellation during final preflight stops submission without revoking a signature', async (t) => {
  const { create, provider, tick } = fixture(t)
  const { join, sign, call } = await create()
  await join(0)
  const v = await join(1)
  await sign(0, v)
  provider.preflight = async () => {
    await call(-1, 'cancel')
  }
  await assert.rejects(sign(1, v), /changed/)
  assert.equal(provider.count, 0)
  assert.equal((await call(0)).status, 'cancelled')
  tick(7)
  provider.proof = { status: 'settled', fee: '200', ledger: 13 }
  assert.equal((await call(1)).status, 'settled')
})
test('Expiry blocks signatures, failed inclusion never fulfills an order', async (t) => {
  const { create, tick, provider, file } = fixture(t)
  const { sign, join, call } = await create()
  await join(0)
  const frozen = await join(1)
  tick(101)
  await assert.rejects(sign(0, frozen), /not collecting/)
  assert.equal((await call(0)).status, 'expired')
  tick(7)
  provider.proof = { status: 'failed', ledger: 61, fee: '200' }
  assert.equal((await call(1)).status, 'failed')
  const db = new DatabaseSync(file)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM crew_outbox').get().n, 0)
  db.close()
})
test('Five shares with unequal decimal amounts require every independent signature', async (t) => {
  const { create, provider } = fixture(t)
  const { join, sign } = await create({
    total: '10.0000001',
    shares: ['1', '4', '2', '2', '1.0000001'].map((amount, i) => ({
      name: 'P' + i,
      amount,
    })),
  })
  let view
  for (let i = 0; i < 5; i++) view = await join(i)
  for (let i = 4; i > 0; i--) await sign(i, view)
  assert.equal(provider.count, 0)
  provider.proof = { status: 'settled', ledger: 385, fee: '500' }
  assert.equal((await sign(0, view)).status, 'settled')
  assert.equal(provider.count, 1)
})

test('Invites reserve distinct names and optional payer wallets', async (t) => {
  const { create, keys } = fixture(t)
  const expected = keys[0].publicKey()
  const first = { name: 'Ada', amount: '4', expected }
  const other = { name: 'Tobi', amount: '6' }
  await assert.rejects(
    create({ shares: [first, { ...other, name: ' ada ' }] }),
    /distinct/,
  )
  await assert.rejects(
    create({ shares: [first, { ...other, expected }] }),
    /different/,
  )
  await assert.rejects(
    create({ merchant: expected, shares: [first, other] }),
    /different/,
  )
  await assert.rejects(
    create({ shares: [{ ...first, expected: 'hello' }, other] }),
    /valid Stellar/,
  )
  const { join, call } = await create({ shares: [first, other] })
  assert.equal((await call(1)).shares[0].expected, undefined)
  assert.equal((await call(0)).shares[0].expected, expected)
  await assert.rejects(join(0, { address: keys[2].publicKey() }), /reserved/)
  await assert.rejects(join(1, { address: expected }), /different/)
  await join(0)
  await assert.rejects(
    join(0, { address: keys[2].publicKey() }),
    /already joined/,
  )
  await assert.rejects(join(0, { asset: 'XLM', cap: '12' }), /already joined/)
  assert.equal((await call(-1)).shares[0].asset, 'USDC')
})
test('Only the organizer can reissue one invite before signing and stale links stay revoked', async (t) => {
  const { create, keys, restart } = fixture(t)
  const expected = keys[0].publicKey()
  const { join, call, invites } = await create({
    shares: [
      { name: 'Ada', amount: '4', expected },
      { name: 'Tobi', amount: '6' },
    ],
  })
  const reset = { index: 0, generation: 0 }
  await assert.rejects(call(1, 'replace', reset), /organizer/)
  await join(0)
  await assert.rejects(call(-1, 'replace', reset), /changed/)
  const result = await call(-1, 'replace', { ...reset, previous: expected })
  assert.notEqual(result.invites[0], invites[0])
  assert.equal(result.invites[1], invites[1])
  assert.equal(result.shares[0].address, undefined)
  assert.equal(result.shares[0].expected, expected)
  restart()
  await assert.rejects(call(0), /invalid/)
  await assert.rejects(join(0), /invalid/)
  await assert.rejects(call(-1, 'replace', reset), /changed/)
  assert.deepEqual((await call(-1)).invites, result.invites)
  await join(0, { token: result.invites[0] })
  await join(1)
  await assert.rejects(
    call(-1, 'replace', {
      index: 1,
      generation: 0,
      previous: keys[1].publicKey(),
    }),
    /locked/,
  )
})
