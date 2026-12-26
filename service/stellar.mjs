// Node-only classic payments on the public Stellar TESTNET. No configurable network or secrets.
import {
  Account,
  Asset,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'
import { review, units, checkSignerAccount } from '../prototype/signatures.mjs'

const endpoint = 'https://horizon-testnet.stellar.org'
const asset = new Asset(
  'USDC',
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
)
const networkPassphrase = Networks.TESTNET
const fee = '100' // stroops per operation
const now = () => Math.floor(Date.now() / 1000)
const digest = (tx) => Buffer.from(tx.hash()).toString('hex')
const amount = (n) =>
  n / 10000000n + '.' + String(n % 10000000n).padStart(7, '0')
const balance = (s) => (/^0(\.0{1,7})?$/.test(s) ? 0n : units(s))
function check(
  ok,
  message = 'The transaction does not match this checkout.',
  retryable = false,
) {
  if (!ok)
    throw Object.assign(new Error(message), {
      publicMessage: message,
      retryable,
    })
}

async function horizon(path, { body, missing, snapshotLedger } = {}) {
  let response
  try {
    response = await fetch(endpoint + path, {
      method: body ? 'POST' : 'GET',
      body,
      cache: 'no-store',
      // Reject redirects via response.ok without following them. Workers support manual.
      redirect: 'manual',
      signal: AbortSignal.timeout(body ? 18000 : 11000),
    })
  } catch {}
  if (response?.status === 404 && missing) return null
  check(
    response?.ok,
    body
      ? 'Checking the ledger for your payment. Do not pay again.'
      : 'Stellar testnet is unavailable. Please try again.',
    true,
  )
  try {
    if (snapshotLedger)
      snapshotLedger.value = Number(response.headers.get('latest-ledger'))
    return await response.json()
  } catch {
    check(false, 'Unable to read Stellar testnet data. Try again.', true)
  }
}

export async function quote(value) {
  const dest = units(value)
  const query = new URLSearchParams({
    source_assets: 'native',
    destination_asset_type: 'credit_alphanum4',
    destination_asset_code: asset.code,
    destination_asset_issuer: asset.issuer,
    destination_amount: amount(dest),
  })
  const paths = await horizon('/paths/strict-receive?' + query)
  const direct = paths._embedded.records.find(
    (p) =>
      p.source_asset_type === 'native' &&
      p.destination_asset_code === asset.code &&
      p.destination_asset_issuer === asset.issuer &&
      p.path.length === 0 &&
      units(p.destination_amount) === dest,
  )
  check(
    direct,
    'No direct XLM route for this share. Choose USDC or try again later.',
  )
  return amount(units(direct.source_amount))
}

async function account(address) {
  check(
    typeof address === 'string' &&
      StrKey.isValidEd25519PublicKey(address) &&
      address !== asset.issuer,
    'Use a valid Stellar testnet G address.',
  )
  const a = await horizon('/accounts/' + address, { missing: true })
  check(
    a?.account_id === address,
    'Account not found. Fund your wallet on Stellar testnet first.',
  )
  const credit = a.balances.find(
    (b) => b.asset_code === asset.code && b.asset_issuer === asset.issuer,
  )
  const native = a.balances.find((b) => b.asset_type === 'native')
  // Avoid accounts that may supply their own liquidity to another buyer's operation.
  check(
    !credit || balance(credit.selling_liabilities) === 0n,
    'Use a wallet without open USDC sell offers.',
  )
  return { a, credit, native }
}

function signer(address, a) {
  try {
    checkSignerAccount(address, a)
  } catch {
    check(
      false,
      'Use a testnet wallet with one active master key and no extra signers.',
    )
  }
}
export async function merchantCheck(merchant, total) {
  try {
    await validateMerchant(merchant, total)
  } catch (error) {
    if (!error.retryable) error.merchant = true
    throw error
  }
}
async function validateMerchant(merchant, total) {
  const { a, credit } = await account(merchant)
  signer(merchant, a)
  check(
    a.data?.['config.memo_required'] !== 'MQ==',
    'Use a merchant address that accepts payments without a memo.',
  )
  check(
    credit?.is_authorized === true,
    'The merchant needs an authorized testnet USDC trustline.',
  )
  check(
    units(credit.limit) -
      balance(credit.balance) -
      balance(credit.buying_liabilities) >=
      units(total),
    'The merchant USDC trustline cannot receive the full amount.',
  )
}

function validate(view) {
  const { shares, total, merchant } = view
  check(Array.isArray(shares) && shares.length >= 1 && shares.length <= 5)
  check(
    new Set([merchant, ...shares.map((s) => s.address)]).size ===
      shares.length + 1,
    'Use different wallets for the merchant and each buyer.',
  )
  check(
    shares.reduce((sum, s) => sum + units(s.amount), 0n) === units(total),
    'Shares must equal the total.',
  )
  for (const s of shares) {
    check(s.asset === 'USDC' || s.asset === 'XLM', 'Choose XLM or USDC.')
    if (s.asset === 'XLM') units(s.cap)
  }
}

// Check cumulative liquidity in execution order. Quotes never reserve liquidity.
// The signed per-operation sendMax remains authoritative if the market changes.
async function forPayer(index, verify) {
  try {
    return await verify()
  } catch (error) {
    if (!error.retryable) error.payer = index
    throw error
  }
}
async function routes(shares) {
  const routed = shares
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => s.asset === 'XLM')
  let cumulative = 0n
  const costs = await Promise.all(
    routed.map(({ s, index }) => {
      const total = amount((cumulative += units(s.amount)))
      return forPayer(index, () => quote(total))
    }),
  )
  let previous = 0n
  for (const [i, cost] of costs.entries()) {
    const current = units(cost)
    await forPayer(routed[i].index, () =>
      check(
        current > previous && current - previous <= units(routed[i].s.cap),
        'The group conversion exceeds an XLM limit. A new quote and approval are needed.',
      ),
    )
    previous = current
  }
}
async function latestLedger() {
  const result = await horizon('/ledgers?limit=1&order=desc')
  const ledger = result?._embedded?.records?.[0]
  check(
    ledger && BigInt(ledger.base_reserve_in_stroops) > 0n,
    'Could not read the testnet reserve. Try again.',
    true,
  )
  check(
    BigInt(ledger.base_fee_in_stroops) <= BigInt(fee),
    'Network fee increased. Wait for the fee to fall.',
    true,
  )
  return ledger
}
function funds(s, index, count, { a, native, credit }, ledger) {
  signer(s.address, a)
  const reserve =
    BigInt(ledger.base_reserve_in_stroops) *
    BigInt(2 + a.subentry_count + a.num_sponsoring - a.num_sponsored)
  const needed =
    (s.asset === 'XLM' ? units(s.cap) : 0n) +
    (index === 0 ? BigInt(fee) * BigInt(count) : 0n)
  check(
    native &&
      balance(native.balance) - balance(native.selling_liabilities) - reserve >=
        needed,
    'This wallet needs more testnet XLM after reserves, fees and open offers.',
  )
  if (s.asset === 'USDC') {
    check(
      credit?.is_authorized === true,
      'Enable the authorized testnet USDC trustline or choose XLM.',
    )
    check(
      balance(credit.balance) >= units(s.amount),
      'This wallet needs more testnet USDC or a different payment asset.',
    )
  }
}

// A join checks only this wallet. Unknown group allocations never delay it.
// The full snapshot below still verifies shared liquidity and all account
// conditions again at transaction construction and before submission.
export async function payerCheck(view, index) {
  return forPayer(index, async () => {
    const s = view.shares[index]
    check(
      s && (s.asset === 'USDC' || s.asset === 'XLM'),
      'Choose test USDC or XLM.',
    )
    check(
      s.address !== view.merchant &&
        !view.shares.some(
          (x, i) =>
            i !== index &&
            (x.address === s.address || x.expected === s.address),
        ),
      'Choose a different wallet for each person.',
    )
    const [ledger, data, estimate] = await Promise.all([
      latestLedger(),
      account(s.address),
      s.asset === 'XLM' ? quote(s.amount) : null,
    ])
    funds(s, index, view.shares.length, data, ledger)
    if (estimate !== null)
      check(
        units(estimate) <= units(s.cap),
        'The quote exceeds your XLM limit. Refresh it or choose USDC.',
      )
  })
}

async function snapshot(view) {
  validate(view)
  const [ledger, accounts] = await Promise.all([
    latestLedger(),
    Promise.all(
      view.shares.map((s, i) => forPayer(i, () => account(s.address))),
    ),
    merchantCheck(view.merchant, view.total),
    routes(view.shares),
  ])
  for (const [i, data] of accounts.entries()) {
    await forPayer(i, () =>
      funds(view.shares[i], i, view.shares.length, data, ledger),
    )
  }
  return accounts[0].a.sequence
}

function construct(view, sequence, maxTime) {
  const b = new TransactionBuilder(
    new Account(view.shares[0].address, sequence),
    {
      networkPassphrase,
      fee,
      timebounds: { minTime: 0, maxTime },
    },
  )
  for (const s of view.shares) {
    const parties = { source: s.address, destination: view.merchant }
    b.addOperation(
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
  }
  return b.build()
}

export async function build(view) {
  const sequence = await snapshot(view)
  const maxTime = Math.min(view.expires, now() + 300)
  check(
    Number.isSafeInteger(maxTime) && maxTime > now() + 10,
    'Checkout window has closed.',
  )
  const unsigned = construct(view, sequence, maxTime).toXDR()
  const hash = review(unsigned, {
    network: networkPassphrase,
    merchant: view.merchant,
    total: view.total,
    asset: asset.toString(),
    maxTime: String(maxTime),
    sequence: String(BigInt(sequence) + 1n),
    fee: String(BigInt(fee) * BigInt(view.shares.length)),
    shares: view.shares.map((s) => ({
      address: s.address,
      amount: s.amount,
      sendAsset: s.asset === 'USDC' ? asset.toString() : 'native',
      sendMax: s.asset === 'USDC' ? s.amount : s.cap,
    })),
  })
  return { unsigned, hash, maxTime }
}

export async function preflight(view) {
  const sequence = await snapshot(view)
  check(
    view.maxTime <= view.expires && view.maxTime > now() + 5,
    'Signing window has closed.',
  )
  const expected = construct(view, sequence, view.maxTime)
  check(
    expected.toXDR() === view.unsigned && digest(expected) === view.hash,
    'The frozen transaction or source wallet sequence changed. Do not sign again.',
  )
}

// Private entry point. The caller validates and combines signatures, rechecks the
// frozen intent and commits a unique durable submission claim before this call.
export async function submit(combinedXdr) {
  await horizon('/transactions', {
    body: new URLSearchParams({ tx: combinedXdr }),
  })
}

// A missing receipt alone is inconclusive. After maxTime, require a closed
// ledger and a consistent source snapshot whose sequence is still the one
// BEFORE this specific transaction. A changed sequence requires further review.
async function confirmUnused(view) {
  if (
    !Number.isSafeInteger(view.maxTime) ||
    view.maxTime <= 0 ||
    view.maxTime >= now() ||
    !view.unsigned
  )
    return null
  validate(view)
  const tx = TransactionBuilder.fromXDR(view.unsigned, networkPassphrase)
  const before = String(BigInt(tx.sequence) - 1n)
  if (
    digest(tx) !== view.hash ||
    construct(view, before, view.maxTime).toXDR() !== view.unsigned
  )
    return null
  const ledger = (await horizon('/ledgers?limit=1&order=desc'))._embedded
    ?.records?.[0]
  const closedAt = Date.parse(ledger?.closed_at) / 1000
  if (
    !Number.isSafeInteger(ledger?.sequence) ||
    ledger.sequence <= 0 ||
    !Number.isSafeInteger(closedAt) ||
    closedAt <= view.maxTime
  )
    return null
  const snapshotLedger = {}
  const source = await horizon('/accounts/' + tx.source, {
    snapshotLedger,
    missing: true,
  })
  if (
    !Number.isSafeInteger(snapshotLedger.value) ||
    snapshotLedger.value < ledger.sequence ||
    source?.account_id !== tx.source ||
    source.sequence !== before
  )
    return null
  return {
    status: 'unpaid',
    hash: view.hash,
    checkedLedger: ledger.sequence,
    closedAt,
  }
}
export async function reconcile(view) {
  check(/^[0-9a-f]{64}$/.test(view.hash))
  const receipt = await horizon('/transactions/' + view.hash, { missing: true })
  if (!receipt) return confirmUnused(view)
  validate(view)
  const envelope = TransactionBuilder.fromXDR(
    receipt.envelope_xdr,
    networkPassphrase,
  )
  const tx = envelope.innerTransaction ?? envelope
  check(
    digest(envelope) === receipt.hash &&
      digest(tx) === view.hash &&
      tx.source === receipt.source_account &&
      tx.sequence === receipt.source_account_sequence &&
      Number.isSafeInteger(receipt.ledger) &&
      receipt.ledger > 0 &&
      view.maxTime <= view.expires,
  )
  // Rebuild independently. Receipt processing may occur after the signing window.
  const expected = construct(
    view,
    String(BigInt(tx.sequence) - 1n),
    view.maxTime,
  )
  check(digest(expected) === view.hash && expected.toXDR() === view.unsigned)
  const result = xdr.TransactionResult.fromXDR(
    receipt.result_xdr,
    'base64',
  ).toJSON()
  const info = { ledger: receipt.ledger, fee: String(receipt.fee_charged) }
  check(result.fee_charged === info.fee)
  const outcome = result.result
  if (
    receipt.successful === false &&
    (outcome.tx_failed ||
      outcome.tx_fee_bump_inner_failed?.result?.result?.tx_failed)
  ) {
    return {
      ...info,
      status: 'failed',
      message:
        'The ledger rejected a payment. All transfers rolled back. A network fee was charged.',
    }
  }
  const applied =
    outcome.tx_success ??
    outcome.tx_fee_bump_inner_success?.result?.result?.tx_success
  check(receipt.successful === true && applied?.length === view.shares.length)
  const participants = new Set([
    view.merchant,
    ...view.shares.map((s) => s.address),
  ])
  const page = await horizon('/transactions/' + receipt.hash + '/operations')
  const ops = page._embedded.records
  check(ops.length === view.shares.length)
  for (const [i, op] of ops.entries()) {
    const s = view.shares[i]
    check(
      op.transaction_successful === true &&
        op.transaction_hash === receipt.hash &&
        op.source_account === s.address &&
        op.from === s.address &&
        op.to === view.merchant &&
        op.asset_code === asset.code &&
        op.asset_issuer === asset.issuer &&
        units(op.amount) === units(s.amount),
    )
    const payment = applied[i].op_inner
    if (s.asset === 'USDC')
      check(op.type === 'payment' && payment.payment === 'success')
    else {
      check(
        op.type === 'path_payment_strict_receive' &&
          op.source_asset_type === 'native' &&
          op.path.length === 0 &&
          units(op.source_max) === units(s.cap) &&
          units(op.source_amount) <= units(s.cap),
      )
      // Check the execution result as well as Horizon's payment index. For an
      // empty path all claims exchange exactly the same XLM/USDC pair.
      const { last, offers } = payment.path_payment_strict_receive.success
      check(
        last.destination === view.merchant &&
          last.asset.credit_alphanum4?.asset_code === asset.code &&
          last.asset.credit_alphanum4?.issuer === asset.issuer &&
          BigInt(last.amount) === units(s.amount),
      )
      let spent = 0n,
        delivered = 0n
      for (const claim of offers) {
        const fill = claim.liquidity_pool ?? claim.order_book
        check(
          fill &&
            !participants.has(fill.seller_id) &&
            fill.asset_bought === 'native' &&
            fill.asset_sold.credit_alphanum4?.asset_code === asset.code &&
            fill.asset_sold.credit_alphanum4?.issuer === asset.issuer,
        )
        spent += BigInt(fill.amount_bought)
        delivered += BigInt(fill.amount_sold)
      }
      check(spent === units(op.source_amount) && delivered === units(s.amount))
    }
  }
  return {
    ...info,
    status: 'settled',
    spent: ops.map((op, i) =>
      view.shares[i].asset === 'XLM' ? op.source_amount : op.amount,
    ),
  }
}
