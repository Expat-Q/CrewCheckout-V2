// A refund is a separate, merchant-signed Testnet transaction. A "ready"
// envelope can be signed and submitted outside this app, so never release
// that reservation on a local timeout or a failed browser request.
import { paymentOutcome } from './payment-outcome.mjs'
import { createHash } from 'node:crypto'
import {
  Account,
  Asset,
  Keypair,
  Memo,
  Operation,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'
import { checkSignerAccount } from '../prototype/signatures.mjs'
import {
  formatRefund,
  refundPlan,
  refundUnits as units,
} from '../prototype/refund-plan.mjs'
import { getNetwork } from './network.mjs'
import { account, horizon, latestLedger } from './stellar.mjs'

export const refundActive = (o) =>
  ['ready', 'pending'].includes(o.refund?.status)
const digest = (tx) => Buffer.from(tx.hash()).toString('hex')
const parse = (x) => TransactionBuilder.fromXDR(x, getNetwork().passphrase)
function check(ok, message, status = 409) {
  if (!ok)
    throw Object.assign(Error(message), {
      publicMessage: message,
      httpStatus: status,
    })
}
function sandbox() {
  check(!getNetwork().isMainnet, 'Refunds are available only on Testnet.', 403)
}
async function preflight(o, amounts) {
  const fee = 100n * BigInt(amounts.filter((a) => units(a) > 0n).length)
  const [seller, ledger] = await Promise.all([
    account(o.merchant),
    latestLedger(),
    ...o.shares.map(async (s, i) => {
      if (!units(amounts[i])) return
      const { a, credit } = await account(s.address)
      const payer = 'Payer ' + (i + 1) + ' (' + s.name + ')'
      check(
        a.data?.['config.memo_required'] !== 'MQ==',
        payer +
          ' requires a destination memo. Automatic group refunds are unavailable. Contact this payer before proceeding.',
      )
      check(
        credit?.is_authorized === true &&
          units(credit.limit) -
            units(credit.balance) -
            units(credit.buying_liabilities) >=
            units(amounts[i]),
        payer +
          (credit?.is_authorized
            ? ' needs more room on their test USDC trustline. Ask them to raise the receiving limit, then recheck.'
            : ' needs an authorized test USDC trustline. Ask them to open their receipt and enable USDC, then recheck.'),
      )
    }),
  ])
  const { a, credit, native } = seller
  try {
    checkSignerAccount(o.merchant, a)
  } catch {
    check(false, 'Use the original single-signer merchant wallet.')
  }
  check(
    credit?.is_authorized === true &&
      units(credit.balance) - units(credit.selling_liabilities) >=
        amounts.reduce((n, x) => n + units(x), 0n),
    'The merchant wallet needs more available test USDC for this refund.',
  )
  const reserve =
    BigInt(ledger.base_reserve_in_stroops) *
    BigInt(2 + a.subentry_count + a.num_sponsoring - a.num_sponsored)
  check(
    native &&
      units(native.balance) - units(native.selling_liabilities) - reserve >=
        fee,
    'The merchant wallet needs more available test XLM for the network fee.',
  )
  return a.sequence
}

function construct(o, r, sequence) {
  const { passphrase, usdcIssuer } = getNetwork()
  const memo = createHash('sha256')
    .update('crew-refund:' + o.hash + ':' + r.preparedRevision)
    .digest()
  const amounts = refundPlan(o.shares, r.amount)
  check(
    amounts.every((a, i) => a === r.amounts[i]),
    'Refund allocations have changed.',
  )
  const builder = new TransactionBuilder(new Account(o.merchant, sequence), {
    networkPassphrase: passphrase,
    fee: '100',
    memo: Memo.hash(memo),
    timebounds: { minTime: 0, maxTime: r.maxTime },
  })
  const asset = new Asset('USDC', usdcIssuer)
  for (const [i, amount] of amounts.entries()) {
    if (units(amount))
      builder.addOperation(
        Operation.payment({
          source: o.merchant,
          destination: o.shares[i].address,
          asset,
          amount,
        }),
      )
  }
  return builder.build()
}
export async function prepareRefund(o, value, revision, now, provider) {
  sandbox()
  check(
    o.status === 'settled' && o.ledger && o.hash && !refundActive(o),
    'A refund requires a confirmed payment with no open refund.',
  )
  check(
    o.shares.reduce((n, s) => n + units(s.refunded ?? '0'), 0n) ===
      units(o.refunded ?? '0') &&
      o.shares.every(
        (s, i) =>
          (o.refundHistory ?? []).reduce(
            (n, r) => n + units(r.amounts[i]),
            0n,
          ) === units(s.refunded ?? '0'),
      ),
    'Refund history needs review before another refund can be prepared.',
  )
  let amounts
  try {
    amounts = refundPlan(o.shares, value)
  } catch (e) {
    check(false, e.message, 400)
  }
  // Recheck against the original ledger before exporting any unsigned body.
  const proof = await provider.reconcile(o)
  check(
    proof?.status === 'settled' && proof.ledger === o.ledger,
    'Unable to verify the original payment on Stellar. No refund started.',
  )
  const sequence = await preflight(o, amounts)
  const r = {
    status: 'ready',
    amount: formatRefund(units(value)),
    amounts,
    preparedRevision: revision,
    maxTime: now() + 180,
  }
  const tx = construct(o, r, sequence)
  return { ...r, hash: digest(tx), unsigned: tx.toXDR(), fee: tx.fee }
}

export async function verifyRefund(o, payload, now) {
  sandbox()
  const r = o.refund
  check(
    o.status === 'settled' &&
      r?.status === 'ready' &&
      payload.hash === r.hash &&
      now() < r.maxTime,
    'This refund is no longer ready. Check the order.',
  )
  try {
    const signed = parse(payload.signed)
    const key = Keypair.fromPublicKey(o.merchant)
    const [sig] = signed.signatures
    if (
      !(signed instanceof Transaction) ||
      digest(signed) !== r.hash ||
      signed.signatures.length !== 1 ||
      !key.verify(signed.hash(), sig.signature.value) ||
      !Buffer.from(key.signatureHint()).equals(Buffer.from(sig.hint.value))
    )
      throw Error()
  } catch {
    check(false, 'Invalid merchant refund signature.', 403)
  }
  const sequence = await preflight(o, r.amounts)
  check(
    now() < r.maxTime &&
      construct(o, r, sequence).toXDR() === r.unsigned &&
      digest(parse(r.unsigned)) === r.hash,
    'Refund terms or sequence changed. Wait for ledger verification.',
  )
}

async function expired(o, tx) {
  const r = o.refund
  const ledger = (await horizon('/ledgers?limit=1&order=desc'))._embedded
    .records[0]
  if (!(
    Number.isSafeInteger(ledger.sequence) &&
    ledger.sequence > 0 &&
    Date.parse(ledger.closed_at) / 1000 > r.maxTime
  ))
    return false
  const snapshotLedger = {}
  const source = await horizon('/accounts/' + o.merchant, { snapshotLedger })
  if (!(
    snapshotLedger.value >= ledger.sequence && source.account_id === o.merchant
  ))
    return false
  if (BigInt(source.sequence) === BigInt(tx.sequence) - 1n) return true
  // A missing receipt alone is inconclusive. Require a different signed body
  // at this exact sequence, inspecting the inner hash of any fee bump.
  const page = await horizon(
    '/accounts/' +
      o.merchant +
      '/transactions?include_failed=true&limit=200&order=desc',
  )
  return page._embedded.records.some((entry) => {
    if (
      entry.source_account !== o.merchant ||
      entry.source_account_sequence !== tx.sequence ||
      !Number.isSafeInteger(entry.ledger) ||
      entry.ledger <= 0
    )
      return false
    const outer = parse(entry.envelope_xdr)
    const inner = outer.innerTransaction ?? outer
    return (
      digest(outer) === entry.hash &&
      inner.source === o.merchant &&
      inner.sequence === tx.sequence &&
      digest(inner) !== r.hash
    )
  })
}

export async function checkRefund(o, now) {
  sandbox()
  const r = o.refund
  const tx = parse(r.unsigned)
  if (
    digest(tx) !== r.hash ||
    construct(o, r, String(BigInt(tx.sequence) - 1n)).toXDR() !== r.unsigned
  )
    return null
  const receipt = await horizon('/transactions/' + r.hash, { missing: true })
  if (!receipt)
    return now() > r.maxTime && (await expired(o, tx))
      ? { status: 'expired' }
      : null
  const outer = parse(receipt.envelope_xdr)
  const inner = outer.innerTransaction ?? outer
  if (
    digest(outer) !== receipt.hash ||
    digest(inner) !== r.hash ||
    receipt.source_account !== o.merchant ||
    receipt.source_account_sequence !== tx.sequence ||
    !Number.isSafeInteger(receipt.ledger) ||
    receipt.ledger <= 0
  )
    return null
  const { result, fee_charged } = xdr.TransactionResult.fromXDR(
    receipt.result_xdr,
    'base64',
  ).toJSON()
  if (fee_charged !== receipt.fee_charged) return null
  const status = paymentOutcome(
    result,
    r.hash,
    !!outer.innerTransaction,
    tx.operations.length,
  )
  if (!status || receipt.successful !== (status === 'settled')) return null
  return { status, ledger: receipt.ledger }
}
export function recordRefund(o, proof) {
  const r = o.refund
  Object.assign(r, proof)
  delete r.unsigned
  if (r.status !== 'settled') return
  o.refunded = formatRefund(units(o.refunded ?? '0') + units(r.amount))
  o.shares.forEach((s, i) => {
    s.refunded = formatRefund(units(s.refunded ?? '0') + units(r.amounts[i]))
  })
  o.refundHistory ??= []
  o.refundHistory.push({ ...r })
}
