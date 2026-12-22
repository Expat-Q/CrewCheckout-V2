import '../scripts/offline/horizon.cjs'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const worker = (
  await import(pathToFileURL(process.argv[2] || 'dist/worker/index.js'))
).default
const db = new DatabaseSync(':memory:')
db.exec(readFileSync('edge/drizzle/0000_checkout.sql', 'utf8'))
const env = {
  DB: {
    prepare(q) {
      const sql = db.prepare(q)
      return {
        first: () => sql.get(),
        bind: (...args) => ({ run: () => ({ meta: sql.run(...args) }) }),
      }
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
  assert(r.ok, data.action + ' ' + JSON.stringify(body))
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
const [seller, a, b] = Array.from({ length: 3 }, () => Keypair.random())
const merchant = seller.publicKey(),
  reference = 'DEMO-401'
const { id, admin } = await prove(
  {
    action: 'issue',
    title: 'Concert',
    seller: 'Venue',
    total: '10',
    requestId: 'c'.repeat(32),
    minutes: 15,
    merchant,
    reference,
  },
  seller,
)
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
  view = await prove(
    {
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
    },
    k,
  )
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
