// Disposable Testnet account. No private keys are exported.
import assert from 'node:assert/strict'
import {
  Account,
  Asset,
  Networks,
  TransactionBuilder,
  Keypair,
  Operation,
} from '@stellar/stellar-sdk/base'
import { POST } from '../app/api/setup/route.ts'
const key = Keypair.random(),
  address = key.publicKey()
async function send(action, signed, status = 200) {
  const response = await POST(
    new Request('http://localhost/api/setup', {
      method: 'POST',
      headers: {
        host: 'localhost',
        origin: 'http://localhost',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ address, action, signed }),
    }),
  )
  const result = await response.json()
  assert.equal(response.status, status, result.error)
  return result
}
await send('fund')
const { sequence, expires } = await send('prepare')
const sign = (code) => {
  const tx = new TransactionBuilder(new Account(address, sequence), {
    networkPassphrase: Networks.TESTNET,
    fee: '100',
    timebounds: { minTime: 0, maxTime: expires },
  })
    .addOperation(
      Operation.changeTrust({
        asset: new Asset(
          code,
          'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
        ),
      }),
    )
    .build()
  tx.sign(key)
  return tx.toXDR()
}
await send('submit', sign('TEST'), 409)
const result = await send('submit', sign('USDC'))
assert.ok(result.hash)
assert.equal((await send('prepare')).ok, true)
console.log(
  'Testnet activation, wrong asset rejection and USDC enablement passed',
  result.hash,
)
