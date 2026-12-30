import type { View } from './core'
import { refundPlan, refundUnits } from '../prototype/refund-plan.mjs'

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

// Rebuild the entire envelope from the receipt and displayed allocation before
// opening the wallet. Reject extra operations, preconditions, signers or fees.
export async function reviewRefund(v: View, now: number) {
  const sdk = await import('@stellar/stellar-sdk/base')
  const r = v.refund
  const reject = () => {
    throw Error(
      'Refund differs from the receipt. Reopen the order before signing.',
    )
  }
  if (!r?.unsigned || !r.amounts || !v.hash) return reject()
  if (
    v.me !== -1 ||
    v.status !== 'settled' ||
    v.uncertain ||
    !v.ledger ||
    !/^[0-9a-f]{64}$/.test(v.hash) ||
    r.status !== 'ready' ||
    r.maxTime <= now ||
    r.maxTime > now + 180 ||
    !Number.isSafeInteger(r.preparedRevision) ||
    !v.shares.length ||
    v.shares.length > 5 ||
    new Set(v.shares.map((s) => s.address)).size !== v.shares.length ||
    v.shares.some((s) => !s.address || s.address === v.merchant) ||
    v.shares.reduce((n, s) => n + refundUnits(s.amount), 0n) !==
      refundUnits(v.total) ||
    v.shares.reduce((n, s) => n + refundUnits(s.refunded ?? '0'), 0n) !==
      refundUnits(v.refunded ?? '0')
  )
    return reject()
  const plan: string[] = refundPlan(v.shares, r.amount)
  if (
    plan.length !== r.amounts.length ||
    plan.some((a, i) => refundUnits(a) !== refundUnits(r.amounts![i]))
  )
    return reject()
  const networkPassphrase = sdk.Networks.TESTNET
  const tx = sdk.TransactionBuilder.fromXDR(r.unsigned, networkPassphrase)
  if (!(tx instanceof sdk.Transaction) || BigInt(tx.sequence) <= 0n)
    return reject()
  const memo = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(
      'crew-refund:' + v.hash + ':' + r.preparedRevision,
    ),
  )
  const asset = new sdk.Asset(
    'USDC',
    'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  )
  const b = new sdk.TransactionBuilder(
    new sdk.Account(v.merchant, (BigInt(tx.sequence) - 1n).toString()),
    {
      networkPassphrase,
      fee: '100',
      timebounds: { minTime: 0, maxTime: r.maxTime },
    },
  ).addMemo(sdk.Memo.hash(hex(new Uint8Array(memo))))
  plan.forEach((amount, i) => {
    if (refundUnits(amount))
      b.addOperation(
        sdk.Operation.payment({
          source: v.merchant,
          destination: v.shares[i].address!,
          asset,
          amount,
        }),
      )
  })
  const expected = b.build()
  if (
    expected.toXDR() !== r.unsigned ||
    String(r.fee) !== expected.fee ||
    hex(expected.hash()) !== r.hash
  )
    return reject()
  return expected
}
