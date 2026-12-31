import { importSnapshot } from './migrate.mjs'
import '../scripts/offline/horizon.cjs'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { backup, DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import {
  StrKey,
  Keypair,
  Networks,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
let worker = (
  await import(pathToFileURL(process.argv[2] || 'dist/worker/index.js'))
).default
let db = new DatabaseSync(':memory:')
db.exec(readFileSync('edge/drizzle/0000_checkout.sql', 'utf8'))
db.exec(readFileSync('edge/drizzle/0001_orders.sql', 'utf8'))
db.exec(readFileSync('edge/drizzle/0002_payer_activity.sql', 'utf8'))
db.exec(readFileSync('edge/drizzle/0003_ticket_inventory.sql', 'utf8'))
const env = {
  CREW_ORDER_KEY: randomBytes(32).toString('hex'),
  DB: {
    prepare(q) {
      const sql = db.prepare(q)
      function stmt(...args) {
        return {
          bind: stmt,
          first: () => sql.get(...args),
          all: () => ({ results: sql.all(...args) }),
          run: () => ({ meta: sql.run(...args) }),
        }
      }
      return stmt()
    },
  },
}
const origin = 'https://checkout.example.org'
let cookie = ''
async function request(data) {
  const r = await worker.fetch(
    new Request(origin + '/api/crew', {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    }),
    env,
  )
  const body = await r.json()
  if (!r.ok)
    throw Object.assign(Error(data.action + ' ' + body.error), {
      status: r.status,
    })
  const c = r.headers.getSetCookie().find((c) => c.startsWith('crew_view='))
  if (c) cookie = c.split(';')[0]
  return body
}
async function prove(intent, k) {
  const signer = k.publicKey()
  const { message, nonce } = await request({
    action: 'challenge',
    signer,
    intent,
  })
  return request({
    ...intent,
    proof: {
      signer,
      nonce,
      signature: Buffer.from(k.signMessage(message)).toString('base64'),
    },
  })
}
let [seller, a, b] = Array.from({ length: 3 }, () => Keypair.random())
const merchant = seller.publicKey(),
  reference = 'DEMO-401'
const issue = (reference, char) =>
  prove(
    {
      action: 'issue',
      title: 'Concert',
      seller: 'Venue',
      total: '10',
      requestId: char.repeat(32),
      minutes: 15,
      merchant,
      reference,
    },
    seller,
  )
const [{ id, admin }, other] = await Promise.all([
  issue(reference, 'c'),
  issue('DEMO-402', 'd'),
])
assert.notEqual(id, other.id)
assert.equal(db.prepare('SELECT COUNT(*) n FROM crew_order').get().n, 2)
assert.equal(
  db.prepare('SELECT count(*) n FROM crew_auth WHERE length(digest)<>64').get()
    .n,
  0,
)
assert.equal((await request({ action: 'history', merchant })).orders.length, 2)
console.log('Concurrent challenges and distinct seller orders persisted')
const { leader } = await request({ action: 'get', id, token: admin })
const { invites } = await request({
  action: 'allocate',
  id,
  token: leader,
  shares: [
    { name: 'Ada', amount: '4' },
    { name: 'Tobi', amount: '6' },
  ],
})
let view
for (const [i, k] of [a, b].entries()) {
  const claim = {
    action: 'join',
    token: invites[i],
    id,
    merchant,
    reference,
    attempt: 1,
    amount: i ? '6' : '4',
    address: k.publicKey(),
    asset: i ? 'XLM' : 'USDC',
    cap: '4',
    feePayer: i === 0,
    feeStroops: i ? 0 : 200,
  }
  if (!i) {
    const rival = Keypair.random()
    const results = await Promise.allSettled([
      prove(claim, k),
      prove({ ...claim, address: rival.publicKey() }, rival),
    ])
    assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
    const rejected = results.find((x) => x.status === 'rejected').reason
    assert.equal(rejected.status, 409)
    if (results[1].status === 'fulfilled') a = rival
    console.log('One concurrent share claim won. Other returned 409.')
  } else view = await prove(claim, k)
}
let submissions = 0,
  envelope
const offline = globalThis.fetch
globalThis.fetch = async (input, opts) => {
  if (opts?.method === 'POST' && new URL(input).pathname === '/transactions') {
    submissions++
    envelope = opts.body.get('tx')
    assert.equal(
      JSON.parse(
        JSON.parse(
          db.prepare('select payload from crew_order where id=?').get(id)
            .payload,
        ).crew[0].body,
      ).status,
      'pending',
    )
  }
  return offline(input, opts)
}
await request({ action: 'start', token: leader, id, revision: view.revision })
for (const [i, k] of [a, b].entries()) {
  const token = invites[i]
  const v = await request({ action: 'get', id, token })
  const tx = TransactionBuilder.fromXDR(v.unsigned, Networks.TESTNET)
  tx.sign(k)
  view = await request({ action: 'sign', id, token, signed: tx.toXDR() })
}
assert.equal(view.status, 'pending')
assert.equal(
  (await request({ action: 'get', id, token: admin })).status,
  'pending',
)
console.log('Worker passed two-wallet test, uncertain result persisted')
assert.equal(submissions, 1)
await assert.rejects(
  prove({ action: 'deliver', id, token: admin, reference, attempt: 1 }, seller),
  (e) => e.status === 409,
)

const legacyData = {}
for (const { payload } of db.prepare('SELECT payload FROM crew_order').all()) {
  for (const [k, rows] of Object.entries(JSON.parse(payload)))
    (legacyData[k] ??= []).push(...rows)
}
const target = new DatabaseSync(':memory:')
for (const file of [
  '0000_checkout.sql',
  '0001_orders.sql',
  '0002_payer_activity.sql',
  '0003_ticket_inventory.sql',
])
  target.exec(readFileSync('edge/drizzle/' + file, 'utf8'))
const legacy = { key: env.CREW_ORDER_KEY, data: legacyData }
await assert.rejects(
  importSnapshot(legacy, target, randomBytes(32).toString('hex')),
)
assert.equal(await importSnapshot(legacy, target, env.CREW_ORDER_KEY), 2)
assert.deepEqual(
  target.prepare('SELECT payload FROM crew_order ORDER BY id').all(),
  db.prepare('SELECT payload FROM crew_order ORDER BY id').all(),
)
target.close()
console.log(
  'Offline legacy migration preserved pending order and validated owner keys',
)
const folder = mkdtempSync(join(tmpdir(), 'crew-edge-'))
try {
  const name = join(folder, 'offline.sqlite')
  await backup(db, name)
  db.close()
  db = new DatabaseSync(name)
  assert.equal(db.prepare('pragma integrity_check').get().integrity_check, 'ok')
  worker = (
    await import(
      pathToFileURL(process.argv[2] || 'dist/worker/index.js') + '?restart'
    )
  ).default
  const health = () => worker.fetch(new Request(origin + '/api/health'), env)
  const correct = env.CREW_ORDER_KEY
  env.CREW_ORDER_KEY = randomBytes(32).toString('hex')
  assert.equal((await health()).status, 503)
  env.CREW_ORDER_KEY = correct
  db.exec('delete from crew_auth')
  cookie = ''
  await assert.rejects(
    request({ action: 'get', id, token: admin }),
    (e) => e.status === 401,
  )
  const { hash } = view
  const common = {
    asset_code: 'USDC',
    asset_issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
    transaction_hash: hash,
    transaction_successful: true,
    to: merchant,
  }
  // Two-operation test fixture from tests/provider.test.mjs with the random seller destination substituted.
  const fixture = Buffer.from(
    'AAAAAAAAAMgAAAAAAAAAAgAAAAAAAAABAAAAAAAAAAAAAAACAAAAAAAAAAEAAAACTNH23vuiN+7Lxf7+JZ+J68S17dSRFr61U2xANPxI1j8AAAABVVNEQwAAAABCPn0F8uyvv+wZKyFaPxvpau242OcCVKvjQT4CB95WsgAAAAADk4cAAAAAAAAAAAABpUfbAAAAAI1c2St0kr+az9xLWQERCGVDBkcxGf4sDmewW/uheQsGAAAAAVVTREMAAAAAQj59BfLsr7/sGSshWj8b6WrtuNjnAlSr40E+AgfeVrIAAAAAA5OHAAAAAAA=',
    'base64',
  )
  const pos = fixture.indexOf(
    StrKey.decodeEd25519PublicKey(
      'GCGVZWJLOSJL7GWP3RFVSAIRBBSUGBSHGEM74LAOM6YFX65BPEFQMYJQ',
    ),
  )
  assert(pos >= 0)
  fixture.set(StrKey.decodeEd25519PublicKey(merchant), pos)
  const previous = globalThis.fetch
  globalThis.fetch = async (input, opts) => {
    const path = new URL(input).pathname
    if (path === '/transactions/' + hash)
      return Response.json({
        hash,
        envelope_xdr: envelope,
        source_account: a.publicKey(),
        source_account_sequence: '1235',
        ledger: 123,
        fee_charged: '200',
        successful: true,
        result_xdr: fixture.toString('base64'),
      })
    if (path === '/transactions/' + hash + '/operations')
      return Response.json({
        _embedded: {
          records: [
            {
              ...common,
              type: 'payment',
              source_account: a.publicKey(),
              from: a.publicKey(),
              amount: '4',
            },
            {
              ...common,
              type: 'path_payment_strict_receive',
              source_account: b.publicKey(),
              from: b.publicKey(),
              amount: '6',
              source_asset_type: 'native',
              source_amount: '2.7609051',
              source_max: '4',
              path: [],
            },
          ],
        },
      })
    return previous(input, opts)
  }
  const clock = Date.now
  const later = clock() + 61000
  Date.now = () => later
  try {
    await Promise.all([worker.scheduled({}, env), worker.scheduled({}, env)])
    await worker.scheduled({}, env)
    const order = JSON.parse(
      db.prepare('SELECT payload FROM crew_order WHERE id=?').get(id).payload,
    )
    assert.equal(JSON.parse(order.crew[0].body).status, 'settled')
    assert.equal(order.outbox.length, 1)
    assert.equal(submissions, 1)
    assert.equal((await health()).status, 200)
    await prove({ action: 'unlock', id, token: admin }, seller)
    assert.equal(
      (await request({ action: 'history', merchant })).orders.length,
      2,
    )
    const paid = await request({ action: 'get', id, token: invites[1] })
    assert.equal(paid.shares[1].spent, '2.7609051')
    assert.equal(
      (
        await prove(
          {
            action: 'receipt',
            token: leader,
            id,
            reference,
            attempt: 1,
            address: a.publicKey(),
          },
          a,
        )
      ).index,
      0,
    )
    await assert.rejects(
      prove(
        {
          action: 'receipt',
          token: leader,
          id,
          reference,
          attempt: 1,
          address: merchant,
        },
        seller,
      ),
      (e) => e.status === 403,
    )
    console.log(
      'Backup + key restore, restart, unattended settlement once, seller reauth, history and wallet-verified receipt passed',
    )
  } finally {
    Date.now = clock
    globalThis.fetch = offline
  }
} finally {
  db.close()
  rmSync(folder, { recursive: true, force: true })
}
