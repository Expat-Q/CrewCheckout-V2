import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@stellar/stellar-sdk'
import { POST } from '../app/api/readiness/route.ts'
import '../scripts/offline/horizon.cjs'

const address = Keypair.random().publicKey()
const merchant = Keypair.random().publicKey()
const receiver = { address, asset: 'receive', amount: '10' }
const usd = {
  address,
  merchant,
  asset: 'USDC',
  amount: '10',
  index: 0,
  count: 2,
}
const xlm = { ...usd, asset: 'XLM', cap: '4', index: 1 }
async function check(
  data,
  status = 200,
  reason,
  origin = 'https://private.example',
) {
  const res = await POST(
    new Request('https://private.example/api/readiness', {
      method: 'POST',
      headers: {
        host: 'private.example',
        origin,
        'content-type': 'application/json',
        'sec-fetch-site': 'same-origin',
      },
      body: JSON.stringify(data),
    }),
  )
  const body = await res.json()
  assert.equal(res.status, status, JSON.stringify(body))
  assert.match(res.headers.get('cache-control'), /no-store/)
  if (reason) assert.match(body.error, reason)
  if (status === 200) assert.deepEqual(body, { ok: true })
}
test('Testnet readiness checks trustline capacity, reserves and XLM cap before approval', async () => {
  await check(receiver)
  await check({ ...receiver, amount: '900.0000001' }, 422, /cannot receive/)
  await check(usd)
  await check({ ...usd, amount: '101' }, 422, /more testnet USDC/)
  await check(xlm)
  await check({ ...xlm, cap: '2' }, 422, /exceeds/)
  await check({ ...xlm, cap: '100' }, 422, /more testnet XLM/)
  await check({ ...xlm, address: merchant }, 422, /different wallet/)
})
test('Readiness rejects invalid or cross-origin checks', async () => {
  await check(usd, 403, /original checkout/, 'https://other.example')
  await check({ ...usd, index: 2 }, 400)
  await check({ ...xlm, cap: '-1' }, 400)
  await check({ ...receiver, address: 'g'.repeat(800) }, 400)
  await check({ ...receiver, amount: '0' }, 400)
})
