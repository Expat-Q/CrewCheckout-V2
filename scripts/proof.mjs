// Read-only proof reader. Neither mode creates keys, signs, or submits.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = (name) =>
  JSON.parse(readFileSync(new URL('../' + name, import.meta.url)))
const { browser: b, horizon: h } = read('docs/filmed-run.json')
const failure = read('evidence/depth-G7JHQ7H3L5.json').tests[0]
const hash = 'c56a8dacb1272faaf8fac019422f0152058fc1bfdcc4c8c1f714feaef86757e4'
const failedHash =
  '6b832d01fab0114666ca6c3b4fd67ebad5049d4f48ab222ef9abc6037fa036a0'
const issuer = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'
const eq = assert.strictEqual
function success(tx, ops) {
  eq(tx.hash, hash)
  eq(tx.successful, true)
  eq(tx.ledger, 6399099)
  eq(tx.operation_count, 2)
  eq(tx.fee_charged, '200')
  eq(tx.created_at, b.createdAt)
  eq(ops.length, 2)
  assert.notEqual(ops[0].from, ops[1].from)
  for (const [i, o] of ops.entries()) {
    eq(o.transaction_hash, hash)
    eq(o.transaction_successful, true)
    eq(o.type, i ? 'path_payment_strict_receive' : 'payment')
    eq(o.from, h.operations[i].from)
    eq(o.to, b.merchant)
    eq(o.asset_code, 'USDC')
    eq(o.asset_issuer, issuer)
    eq(o.amount, i ? '6.0000000' : '4.0000000')
  }
  eq(ops[1].source_asset_type, 'native')
  eq(ops[1].source_amount, '2.8825897')
  eq(ops[1].source_max, '4.0000000')
}
success(h.transaction, h.operations)
eq(b.hash, hash)
eq(b.issuer, issuer)
eq(b.ledger, 6399099)
eq(b.feeStroops, '200')
eq(b.usdcBefore, '0.0000000')
eq(b.usdcAfter, '10.0000000')
eq(b.receipts, 2)
eq(b.secondSpentXLM, h.operations[1].source_amount)
eq(b.deliveryRecorded, true)
eq(failure.hash, failedHash)
eq(failure.successful, false)
eq(failure.ledger, 6373011)
eq(failure.feeStroops, '300')
eq(failure.limit, '13')
eq(
  failure.result.result.tx_failed[2].op_inner.path_payment_strict_receive,
  'over_sendmax',
)
for (const state of [failure.before, failure.after]) {
  eq(state.merchant.crew, '0.0000000')
  eq(state.alice.crew, '20.0000000')
}
console.log(
  'Saved records agree. Merchant 0 → 10 test USDC. Separate failure 0 → 0 CREWUSD.',
)
if (process.argv.includes('--live')) {
  async function get(path) {
    const r = await fetch(
      'https://horizon-testnet.stellar.org/transactions/' + path,
      { signal: AbortSignal.timeout(25000) },
    )
    if (!r.ok)
      throw Error(
        'Horizon HTTP ' +
          r.status +
          ' for ' +
          path +
          '. Live verification incomplete. Check availability or testnet reset.',
      )
    return r.json()
  }
  const [tx, page, f] = await Promise.all([
    get(hash),
    get(hash + '/operations'),
    get(failedHash),
  ])
  success(tx, page._embedded.records)
  eq(f.hash, failedHash)
  eq(f.ledger, 6373011)
  eq(f.operation_count, 3)
  eq(f.successful, false)
  eq(f.result_xdr, failure.resultXdr)
  eq(f.fee_charged, '300')
  console.log(
    'Horizon confirms both transactions, both success operations and the failed result XDR.',
  )
}
