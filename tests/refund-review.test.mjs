import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  Account,
  Asset,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk'
import { reviewRefund } from '../app/refund-review.ts'

const now = 1850000000
const owner = Keypair.random()
const merchant = owner.publicKey()
const alice = Keypair.random().publicKey()
const bob = Keypair.random().publicKey()
const hash = 'a'.repeat(64)
const asset = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
)
function fixture({
  fee = '100',
  destination = alice,
  assetIn = asset,
  amount = '2',
  paymentHash = hash,
} = {}) {
  const tx = new TransactionBuilder(new Account(merchant, '42'), {
    networkPassphrase: Networks.TESTNET,
    fee,
    memo: Memo.hash(
      createHash('sha256')
        .update('crew-refund:' + paymentHash + ':3')
        .digest(),
    ),
    timebounds: { minTime: 0, maxTime: now + 180 },
  })
    .addOperation(
      Operation.payment({
        source: merchant,
        destination,
        asset: assetIn,
        amount,
      }),
    )
    .addOperation(
      Operation.payment({
        source: merchant,
        destination: bob,
        asset,
        amount: '3',
      }),
    )
    .build()
  return {
    merchant,
    hash,
    status: 'settled',
    me: -1,
    ledger: 100,
    total: '10',
    revision: 4,
    shares: [
      { address: alice, amount: '4' },
      { address: bob, amount: '6' },
    ],
    refund: {
      status: 'ready',
      amount: '5',
      amounts: ['2', '3'],
      hash: Buffer.from(tx.hash()).toString('hex'),
      fee: tx.fee,
      unsigned: tx.toXDR(),
      preparedRevision: 3,
      maxTime: now + 180,
    },
  }
}
test('Wallet review reconstructs the exact partial Testnet refund with seller as sole signer', async () => {
  const v = fixture()
  const tx = await reviewRefund(v, now)
  assert.equal(tx.toXDR(), v.refund.unsigned)
  tx.sign(owner)
  assert.ok(owner.verify(tx.hash(), tx.signatures[0].signature.value))
})
test('Wallet review refuses expired or redirected refunds, unsafe assets, amounts, memo and fees', async () => {
  for (const change of [
    { fee: '500' },
    { destination: bob },
    { assetIn: Asset.native() },
    { amount: '2.0000001' },
    { paymentHash: 'b'.repeat(64) },
  ]) {
    await assert.rejects(reviewRefund(fixture(change), now), /differs/)
  }
  const v = fixture()
  await assert.rejects(reviewRefund(v, now + 180), /differs/)
  v.refund.amounts = ['1', '4']
  await assert.rejects(reviewRefund(v, now), /differs/)
})
