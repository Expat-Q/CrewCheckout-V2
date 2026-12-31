import assert from 'node:assert/strict'
import { TransactionBuilder, Networks } from '@stellar/stellar-sdk'
import { getNetwork } from '../../service/network.mjs'

// Two real SDK-signed USDC payments with a synthetic Horizon ledger.
// The submit response is lost, forcing the server to reconcile the receipt.
export function paymentLedger(t, merchant, payers, now) {
  const asset = {
    asset_code: 'USDC',
    asset_type: 'credit_alphanum4',
    asset_issuer: getNetwork().usdcIssuer,
  }
  const sent = [],
    receipts = new Map(),
    ops = new Map()
  const page = (records) => ({ _embedded: { records } })
  let sequence = 3
  const state = {}
  const parse = (s) => TransactionBuilder.fromXDR(s, Networks.TESTNET)
  function include(signed) {
    const tx = parse(signed),
      hash = Buffer.from(tx.hash()).toString('hex')
    if (tx.source === merchant) sequence++
    receipts.set(hash, {
      hash,
      ledger: 100 + receipts.size,
      envelope_xdr: signed,
      source_account: tx.source,
      source_account_sequence: tx.sequence,
      successful: true,
      fee_charged: '200',
      // Two successful classic payment operations.
      result_xdr:
        'AAAAAAAAAMgAAAAAAAAAAgAAAAAAAAABAAAAAAAAAAAAAAABAAAAAAAAAAA=',
    })
    ops.set(
      hash,
      page(
        tx.operations.map((op) => ({
          ...asset,
          transaction_hash: hash,
          transaction_successful: true,
          source_account: op.source,
          from: op.source,
          to: op.destination,
          type: 'payment',
          amount: op.amount,
        })),
      ),
    )
  }
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const { origin, pathname } = new URL(url)
    assert.equal(origin, 'https://horizon-testnet.stellar.org')
    const [, where, id, sub] = pathname.split('/')
    if (where === 'accounts')
      return Response.json(
        {
          account_id: id,
          data:
            state.memo && id === payers[1].publicKey()
              ? { 'config.memo_required': 'MQ==' }
              : {},
          sequence: String(id === merchant ? sequence : 3),
          signers: [{ key: id, type: 'ed25519_public_key', weight: 1 }],
          thresholds: { low_threshold: 1, med_threshold: 1 },
          subentry_count: 1,
          num_sponsoring: 0,
          num_sponsored: 0,
          balances: [
            { asset_type: 'native', balance: '10', selling_liabilities: '0' },
            {
              ...asset,
              is_authorized: !(state.blocked && id === payers[0].publicKey()),
              limit:
                state.limited && id === payers[1].publicKey() ? '15' : '100',
              balance: '15',
              buying_liabilities: '0',
              selling_liabilities: '0',
            },
          ],
        },
        { headers: { 'latest-ledger': '210' } },
      )
    if (where === 'ledgers')
      return Response.json(
        page([
          {
            sequence: 209,
            closed_at: new Date(now() * 1000).toISOString(),
            base_reserve_in_stroops: 5000000,
            base_fee_in_stroops: 100,
          },
        ]),
      )
    assert.equal(where, 'transactions')
    if (opts.method === 'POST') {
      const signed = opts.body.get('tx')
      sent.push(signed)
      if (!state.delayed) include(signed)
      return new Response(null, { status: 504 })
    }
    return receipts.has(id)
      ? Response.json((sub ? ops : receipts).get(id))
      : new Response(null, { status: 404 })
  })
  return { state, parse, include, sent, receipts }
}
